// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {makeNonlinearMosBench,exampleMosCurves} from '../web/mosfet-nonlinear-capacitance.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
try{
 for(const id of ['nmos','pmos'])for(const dt of [100e-9,250e-9]){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   const b=makeNonlinearMosBench(id,exampleMosCurves,dt),pol=b.family.polarity,keys=['GS','GD','DS'];
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csNonlinearCapacitors==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,{circuit,pol})=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);
    await s.importCircuit(circuit,false);
    const es=s.getElements(),mos=es.find(e=>e.getType()==='MosfetElm'),caps=es.filter(e=>e.getType()==='CapacitorElm'),res=es.filter(e=>e.getType()==='ResistorElm');
    if(!mos||caps.length!==3||res.length!==2)throw Error('Native MOS C(V) import mismatch');
    let start=s.getTime(),last=start,phase=0;
    const state={samples:[],done:false,error:null,charged:null,roundtrip:null};w.__mosCV=state;
    s.setExtVoltage('GATE_STEP',0);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const t=now-start,v=n=>s.getNodeVoltage(n);
      const info=s.csNonlinearCapacitors();
      if(info.length!==3)throw Error('Missing native nonlinear capacitor state');
      const row={internal:info.map(x=>x.voltage),q:info.map(x=>x.charge),sr:info.map(x=>x.seriesResistance),nativeI:info.map(x=>x.current),t,phase,sup:v('SUP'),drive:v('DRIVE'),g:v('CTRL'),d:v('OUT'),s:v('REF'),load:res[0].getCurrent(),gate:res[1].getCurrent(),channel:mos.getCurrent(),i:caps.map(e=>e.getCurrent()),v:caps.map(e=>e.getVoltageDiff())};
      if(!Object.values(row).flat().every(Number.isFinite))throw Error('Nonfinite MOS reading');
      state.samples.push(row);
      if(phase===0&&t>=.0001){phase=1;s.setExtVoltage('GATE_STEP',5*pol);}
      if(phase===1&&t>=.0002){state.charged=s.exportCircuit();phase=2;s.setExtVoltage('GATE_STEP',0);}
      if(t>=.0003)state.done=true;
      if(state.samples.length>5000)throw Error('Sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },{circuit:b.circuit,pol});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__mosCV?.done,null,{timeout:60000});
   const state=await frame.evaluate(async f=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;
    const state=w.__mosCV;
    const extract=xml=>{
      const d=new w.DOMParser().parseFromString(xml,'application/xml');
      return {caps:[...d.documentElement.querySelectorAll('c')].map(e=>({cv:e.getAttribute('csCv'),vd:e.getAttribute('vd'),sr:Number(e.getAttribute('sr')??0)})),model:[...d.documentElement.querySelectorAll('mm')].map(e=>({name:e.getAttribute('nm'),gs:e.getAttribute('cgs'),gd:e.getAttribute('cgd')}))};
    };
    if(state.charged){const before=extract(state.charged);await s.importCircuit(state.charged,false);state.roundtrip={before,after:extract(s.exportCircuit())};}
    return state;
   });
   const a=state.samples,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   if(a.length<2)throw Error('No accepted MOS C(V) samples: '+state.error);
   let maxChargeA=0,maxGateKclA=0,maxDrainKclA=0,maxOhmA=0,maxStep=0,maxIntegratedC=0,maxInternalResidualV=0,maxNativeChargeResidualC=0,maxNativeCurrentResidualA=0,maxTerminalOnlyResidualA=0;
   // Independently reconstruct dielectric voltage from the two external
   // terminals and measured branch current. Native validation may insert
   // 0.1 ohm in an ideal capacitor loop. Do not equate Vterminal and Vdielectric.
   const dielectric=(r,i)=>r.v[i]-r.i[i]*r.sr[i];
   const totals=[0,0,0],q0=keys.map((k,i)=>b.laws[k].charge(dielectric(a[0],i)));
   const series=a[0].sr;let worst=null;
   for(let j=1;j<a.length;j++){
    const p=a[j-1],r=a[j],step=r.t-p.t;maxStep=Math.max(maxStep,step);
    if(!(step>0&&step<=dt*1.001))throw Error('Unexpected accepted timestep');
    for(let i=0;i<3;i++){
     const law=b.laws[keys[i]],q=law.charge(dielectric(r,i)),old=law.charge(dielectric(p,i));
     const residual=Math.abs(r.i[i]-(q-old)/step);
     if(residual>maxChargeA){maxChargeA=residual;worst={branch:keys[i],t:r.t,phase:r.phase,sr:r.sr[i],terminal:r.v[i],dielectric:dielectric(r,i),accepted:r.internal[i],measuredA:r.i[i],expectedA:(q-old)/step};}
     maxInternalResidualV=Math.max(maxInternalResidualV,Math.abs(r.internal[i]-dielectric(r,i)));
     maxNativeChargeResidualC=Math.max(maxNativeChargeResidualC,Math.abs(r.q[i]-q));
     maxNativeCurrentResidualA=Math.max(maxNativeCurrentResidualA,Math.abs(r.nativeI[i]-r.i[i]));
     maxTerminalOnlyResidualA=Math.max(maxTerminalOnlyResidualA,Math.abs(r.i[i]-(law.charge(r.v[i])-law.charge(p.v[i]))/step));
     totals[i]+=r.i[i]*step;maxIntegratedC=Math.max(maxIntegratedC,Math.abs(totals[i]-(q-q0[i])));
    }
    maxGateKclA=Math.max(maxGateKclA,Math.abs(r.gate-r.i[0]-r.i[1]));
    maxDrainKclA=Math.max(maxDrainKclA,Math.abs(r.load+r.i[1]-r.i[2]-pol*r.channel));
    maxOhmA=Math.max(maxOhmA,Math.abs(r.gate-(r.drive-r.g)/1000),Math.abs(r.load-(r.sup-r.d)/1000));
   }
   const first=a.filter(r=>r.phase===0).at(-1),on=a.filter(r=>r.phase===1).at(-1),off=a.at(-1),rt=state.roundtrip;
   const checks={
    coverage:a.length>=Math.floor(.0003/dt)-2&&!state.error&&errors.length===0&&!!first&&!!on&&!!off,
    sources:a.every(r=>near(r.sup,5*pol,.001)&&near(r.drive,r.phase===1?5*pol:0,.001)&&near(r.s,0,1e-8)),
    pins:a.every(r=>near(r.v[0],r.g-r.s,1e-8)&&near(r.v[1],r.g-r.d,1e-8)&&near(r.v[2],r.d-r.s,1e-8)),
    switches:Math.abs(first?.g)<.01&&pol*first?.d>4.9&&pol*on?.g>4.9&&pol*on?.d<.2&&Math.abs(off?.g)<.01&&pol*off?.d>4.9,
    // The generated fixture has zero explicit ESR; the pinned native
    // loop validator is allowed to insert its documented 0.1 ohm only.
    nativeLoopResistance:series.some(x=>x===.1)&&series.every(x=>x===0||x===.1)&&a.every(r=>r.sr.every((x,i)=>x===series[i])),
    dielectric:maxInternalResidualV<1e-8&&maxNativeChargeResidualC<1e-15&&maxNativeCurrentResidualA<1e-12,
    charge:maxChargeA<1e-8&&maxIntegratedC<1e-12,
    kcl:maxGateKclA<1e-7&&maxDrainKclA<1e-6&&maxOhmA<1e-8,
    excitation:keys.every((k,i)=>Math.abs(b.laws[k].charge(dielectric(on,i))-b.laws[k].charge(dielectric(first,i)))>1e-9),
    roundtrip:!!rt&&rt.before.caps.length===3&&rt.before.caps.every((x,i)=>x.cv===b.laws[keys[i]].points.map(p=>p.join(',')).join(';')&&x.vd!==null&&near(Number(x.vd),dielectric(on,i),1e-8)&&x.sr===series[i])&&JSON.stringify(rt.before)===JSON.stringify(rt.after)&&rt.before.model.some(m=>m.name===b.model&&Number(m.gs??0)===0&&Number(m.gd??0)===0)
   };
   rows.push({id,dt,checks,evidence:{samples:a.length,seriesResistanceOhm:series,maxInternalResidualV,maxNativeChargeResidualC,maxNativeCurrentResidualA,maxTerminalOnlyResidualA,worst,maxChargeA,maxIntegratedC,maxGateKclA,maxDrainKclA,maxOhmA,maxStep,gateOnV:on?.g,drainOnV:on?.d,drainOffV:off?.d},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({id,dt,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===4&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-mos-capacitance-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
