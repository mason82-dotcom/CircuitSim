// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {makeBjtChargeBench,exampleBjtCharge,bjtStaticCurrents} from '../web/bjt-charge.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
try{
 for(const id of ['npn','pnp'])for(const reverse of [false,true])for(const dt of [100e-9,250e-9]){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   const b=makeBjtChargeBench(id,exampleBjtCharge,{reverse,dt}),pol=b.polarity,keys=['BE','BC'];
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.getElements==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,{circuit,pol,reverse})=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);await s.importCircuit(circuit,false);
    const es=s.getElements(),caps=es.filter(e=>e.getType()==='CapacitorElm'),res=es.filter(e=>e.getType()==='ResistorElm');
    if(!es.some(e=>e.getType()==='TransistorElm')||caps.length!==2||res.length!==3)throw Error('Native BJT charge import mismatch');
    let start=s.getTime(),last=start,phase=0;
    const state={samples:[],done:false,error:null,charged:null,roundtrip:null};w.__bjtQ=state;
    s.setExtVoltage('BASE_STEP',0);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const t=now-start,v=n=>s.getNodeVoltage(n);
      const row={t,phase,sup:v('SUP'),drive:v('DRIVE'),b:v('BASE'),c:v(reverse?'COM':'OUT'),e:v(reverse?'OUT':'COM'),ref:v('REF'),r:res.map(e=>e.getCurrent()),i:caps.map(e=>e.getCurrent()),v:caps.map(e=>e.getVoltageDiff())};
      if(!Object.values(row).flat().every(Number.isFinite))throw Error('Nonfinite BJT sample');
      state.samples.push(row);
      if(phase===0&&t>=.0001){phase=1;s.setExtVoltage('BASE_STEP',3*pol);}
      if(phase===1&&t>=.0002){state.charged=s.exportCircuit();phase=2;s.setExtVoltage('BASE_STEP',0);}
      if(t>=.0003)state.done=true;
      if(state.samples.length>5000)throw Error('Sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },{circuit:b.circuit,pol,reverse});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__bjtQ?.done,null,{timeout:60000});
   const state=await frame.evaluate(async f=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;
    const state=w.__bjtQ,extract=xml=>{
      const d=new w.DOMParser().parseFromString(xml,'application/xml');
      return {caps:[...d.documentElement.querySelectorAll('c')].map(e=>({cv:e.getAttribute('csCv'),vd:e.getAttribute('vd')})),models:[...d.documentElement.querySelectorAll('tm')].map(e=>({name:e.getAttribute('nm'),parasites:['cje','cjc','tf','tr'].map(k=>Number(e.getAttribute(k)??0))}))};
    };
    if(state.charged){const before=extract(state.charged);await s.importCircuit(state.charged,false);state.roundtrip={before,after:extract(s.exportCircuit())};}
    return state;
   });
   const a=state.samples,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   if(a.length<2)throw Error('No accepted BJT samples: '+state.error);
   let maxChargeA=0,maxIntegratedC=0,maxTerminalA=0,maxKclA=0,maxOhmA=0,maxStep=0;
   const totals=[0,0],q0=keys.map((k,i)=>b.laws[k].charge(a[0].v[i]));
   for(let j=1;j<a.length;j++){
    const p=a[j-1],r=a[j],step=r.t-p.t;maxStep=Math.max(maxStep,step);
    if(!(step>0&&step<=dt*1.001))throw Error('Unexpected accepted timestep');
    for(let i=0;i<2;i++){
     const law=b.laws[keys[i]],q=law.charge(r.v[i]),old=law.charge(p.v[i]);
     maxChargeA=Math.max(maxChargeA,Math.abs(r.i[i]-(q-old)/step));
     totals[i]+=r.i[i]*step;maxIntegratedC=Math.max(maxIntegratedC,Math.abs(totals[i]-(q-q0[i])));
    }
    const dc=bjtStaticCurrents(r.b-r.e,r.b-r.c,pol,b.parameters);
    const base=dc.ib+r.i[0]+r.i[1],collector=dc.ic-r.i[1],emitter=dc.ie-r.i[0];
    maxTerminalA=Math.max(maxTerminalA,Math.abs(r.r[1]-base),Math.abs(r.r[0]-(reverse?emitter:collector)),Math.abs(r.r[2]+(reverse?collector:emitter)));
    maxKclA=Math.max(maxKclA,Math.abs(r.r[0]+r.r[1]-r.r[2]));
    const out=reverse?r.e:r.c,com=reverse?r.c:r.e;
    maxOhmA=Math.max(maxOhmA,Math.abs(r.r[0]-(r.sup-out)/2000),Math.abs(r.r[1]-(r.drive-r.b)/1000),Math.abs(r.r[2]-com));
   }
   const first=a.filter(r=>r.phase===0).at(-1),on=a.filter(r=>r.phase===1).at(-1),off=a.at(-1),rt=state.roundtrip;
   const active=r=>pol*(reverse?r.b-r.c:r.b-r.e),output=r=>pol*(reverse?r.e:r.c);
   const checks={
    coverage:a.length>=Math.floor(.0003/dt)-2&&!state.error&&errors.length===0&&!!first&&!!on&&!!off,
    sources:a.every(r=>near(r.sup,3*pol,.001)&&near(r.drive,r.phase===1?3*pol:0,.001)&&near(r.ref,0,1e-8)),
    pins:a.every(r=>near(r.v[0],r.b-r.e,1e-8)&&near(r.v[1],r.b-r.c,1e-8)),
    states:active(first)<.01&&output(first)>2.9&&active(on)>.45&&active(on)<.85&&output(on)<1&&Math.abs(active(off))<.01&&output(off)>2.9,
    charge:maxChargeA<1e-8&&maxIntegratedC<1e-12,
    kcl:maxTerminalA<2e-6&&maxKclA<1e-7&&maxOhmA<1e-8,
    excitation:keys.every((k,i)=>Math.abs(b.laws[k].charge(on.v[i])-b.laws[k].charge(first.v[i]))>1e-10),
    roundtrip:!!rt&&rt.before.caps.length===2&&rt.before.caps.every((x,i)=>x.cv===b.laws[keys[i]].points.map(p=>p.join(',')).join(';')&&x.vd!==null&&near(Number(x.vd),on.v[i],1e-8))&&JSON.stringify(rt.before)===JSON.stringify(rt.after)&&rt.before.models.some(m=>m.name===b.model&&m.parasites.every(x=>x===0))
   };
   rows.push({id,reverse,dt,checks,evidence:{samples:a.length,maxChargeA,maxIntegratedC,maxTerminalA,maxKclA,maxOhmA,maxStep,onJunctionV:active(on),onOutputV:output(on),offOutputV:output(off)},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({id,reverse,dt,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===8&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-bjt-charge-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
