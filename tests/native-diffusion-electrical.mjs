// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {defaultJunction,diffusionStep,diffusionState,makeDiffusionDiodeCandidate} from '../web/native-diffusion-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[100e-9,50e-9].flatMap(dt=>[0,2].map(rs=>({dt,rs,tau:2e-6})));
cases.push({dt:50e-9,rs:0,tau:0});
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csDiffusionDiodes==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame'),candidate=makeDiffusionDiodeCandidate(c.tau||2e-6);
   await frame.evaluate(async(f,{c,candidate,Is})=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);
    const doc=new w.DOMParser().parseFromString(candidate,'application/xml'),d=doc.documentElement.querySelector('d');
    doc.documentElement.setAttribute('ts',String(c.dt));
    if(!c.tau)d.removeAttribute('csTau');
    if(c.rs){
      const m=doc.createElement('dm');for(const [k,v] of Object.entries({nm:'CsDiffusionR2',f:0,is:Is,rs:c.rs,n:2,bv:0}))m.setAttribute(k,String(v));
      doc.documentElement.insertBefore(m,d);d.setAttribute('mo','CsDiffusionR2');
    }
    const label=(x,y,nm)=>'<ln x="'+x+' '+y+' '+(x+32)+' '+y+'" f="0" te="'+nm+'"/>';
    const parts=['<ExtVoltage x="512 64 512 32" f="0" wf="1" maxv="0" nm="DRIVE"/>',label(512,64,'SUP'),
      '<r x="512 224 576 224" f="0" r="100"/>',label(512,224,'SUP'),label(576,224,'DIODE_A'),
      '<g x="960 400 960 416" f="0"/>',label(960,400,'DIODE_K')];
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()==='DiodeElm'),res=es.find(e=>e.getType()==='ResistorElm');
    if(!device||!res)throw Error('Native diffusion fixture import mismatch');
    let start=s.getTime(),last=start,phase=0;
    const state={samples:[],done:false,error:null,forwardXml:null,forwardQ:null,roundtrip:null};w.__diffusion=state;
    s.setExtVoltage('DRIVE',5);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const t=now-start,v=n=>s.getNodeVoltage(n),info=s.csDiffusionDiodes();
      if(info.length!==(c.tau?1:0))throw Error('Incorrect diffusion opt-in');
      const row={t,phase,supply:v('SUP'),out:v('DIODE_A'),ground:v('DIODE_K'),i:res.getCurrent(),deviceI:device.getCurrent(),deviceV:device.getVoltageDiff(),q:info[0]?.charge??0,junction:info[0]?.junctionVoltage??device.getVoltageDiff()};
      if(!Object.values(row).every(Number.isFinite))throw Error('Nonfinite diode reading');
      state.samples.push(row);
      if(phase===0&&t>=40e-6){state.forwardXml=s.exportCircuit();state.forwardQ=row.q;phase=1;s.setExtVoltage('DRIVE',-5);}
      if(t>=80e-6)state.done=true;
      if(state.samples.length>5000)throw Error('Sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },{c,candidate,Is:defaultJunction.Is});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__diffusion?.done,null,{timeout:60000});
   const v=await frame.evaluate(async(f,c)=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;
    const state=w.__diffusion;
    if(state.forwardXml){
     const d=new w.DOMParser().parseFromString(state.forwardXml,'application/xml').documentElement.querySelector('d');
     const saved={tau:d.getAttribute('csTau'),q:d.getAttribute('csQd'),model:d.getAttribute('mo')};
     await s.importCircuit(state.forwardXml,false);
     const loaded=s.csDiffusionDiodes();
     state.roundtrip={saved,loaded:loaded.map(x=>({tau:x.tau,charge:x.charge,model:x.model}))};
    }
    return state;
   },c);
   const a=v.samples,m={...defaultJunction,rs:c.rs},near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   let maxCurrentResidualA=0,maxVoltageResidualV=0,maxChargeResidualC=0,maxKclA=0,maxStep=0,extractedC=0;
   for(let j=1;j<a.length;j++){
    const p=a[j-1],z=a[j],dt=z.t-p.t;maxStep=Math.max(maxStep,dt);
    if(!(dt>0&&dt<=c.dt*1.001))throw Error('Unexpected accepted timestep');
    const expected=diffusionStep({supply:z.supply,resistance:100,dt,tau:c.tau,previousQ:p.q,model:m});
    maxCurrentResidualA=Math.max(maxCurrentResidualA,Math.abs(z.i-expected.current),Math.abs(z.deviceI-z.i));
    maxVoltageResidualV=Math.max(maxVoltageResidualV,Math.abs(z.out-expected.terminalV),Math.abs(z.junction-(z.out-z.i*c.rs)));
    maxChargeResidualC=Math.max(maxChargeResidualC,Math.abs(z.q-diffusionState(z.junction,c.tau,m).q));
    maxKclA=Math.max(maxKclA,Math.abs(z.i-(z.supply-z.out)/100));
    if(z.phase===1)extractedC-=(z.i-diffusionState(z.junction,c.tau,m).i)*dt;
   }
   const reverse=a.filter(z=>z.phase===1),forward=a.filter(z=>z.phase===0),peakReverseA=Math.min(...reverse.map(z=>z.i)),rt=v.roundtrip;
   const checks={
    coverage:a.length>=Math.floor(80e-6/c.dt)-2&&!v.error&&errors.length===0&&forward.length>100&&reverse.length>100,
    sources:a.every(z=>near(z.supply,z.phase===0?5:-5,.001)&&near(z.ground,0,1e-8)&&near(z.deviceV,z.out,1e-8)),
    reference:maxCurrentResidualA<(c.tau?1e-7:2e-6)&&maxVoltageResidualV<(c.tau?1e-5:.0002)&&maxChargeResidualC<1e-12&&maxKclA<1e-8,
    extraction:c.tau?v.forwardQ>50e-9&&peakReverseA<-.01&&near(extractedC,v.forwardQ,2e-11)&&a.at(-1)?.q===0:peakReverseA> -2e-6&&Math.abs(extractedC)<1e-11&&v.forwardQ===0,
    final:near(a.at(-1)?.i,-m.Is,1e-8),
    roundtrip:!!rt&&(c.tau?Number(rt.saved.tau)===c.tau&&rt.saved.q!==null&&near(Number(rt.saved.q),v.forwardQ,1e-15)&&rt.loaded.length===1&&near(rt.loaded[0].charge,v.forwardQ,1e-15)&&rt.loaded[0].tau===c.tau&&rt.loaded[0].model===(c.rs?'CsDiffusionR2':'default'):rt.saved.tau===null&&rt.loaded.length===0)
   };
   rows.push({...c,checks,evidence:{samples:a.length,storedC:v.forwardQ,extractedC,peakReverseA,maxCurrentResidualA,maxVoltageResidualV,maxChargeResidualC,maxKclA,maxStep},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-diffusion-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
