// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {createCapacitanceLaw,depletionTable,makeNativeCapacitanceBench} from '../web/nonlinear-capacitance.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[];
await context.route('**/*',r=>new URL(r.request().url()).origin===origin||/^(data:|blob:|about:)/.test(r.request().url())?r.continue():r.abort());
try{
 for(const dt of [1e-7,2.5e-7])for(const direction of ['charge','discharge']){
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   const law=createCapacitanceLaw(depletionTable({CJO:900e-12,VJ:1.9,M:.95,maxV:10})),resistance=1000;
   const initialV=direction==='charge'?0:10,driveV=10-initialV;
   const circuit=makeNativeCapacitanceBench(law,{resistance,initialV,driveV,dt});
   await page.goto(base+'/');await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.getElements==='function');
   await page.locator('#frame').evaluate(async(frame,{circuit,initialV,driveV})=>{
    const w=frame.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);await s.importCircuit(circuit,false);s.setExtVoltage('CV_STEP',initialV);
    const es=s.getElements(),r=es.find(e=>e.getType()==='ResistorElm'),c=es.find(e=>e.getType()==='CapacitorElm');
    if(!r||!c||!s.exportCircuit().includes('csCv='))throw Error('Native C(V) import/export mismatch');
    const start=s.getTime(),state={samples:[],last:-Infinity,changed:false,done:false,error:null,roundtrip:s.exportCircuit()};w.__nlcap=state;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime()-start;if(t<=state.last)return;state.last=t;
      if(t<20e-6)return;
      const v=n=>s.getNodeVoltage(n),row=[t,v('SUP'),v('OUT'),v('REF'),r.getCurrent(),c.getCurrent()];
      if(!row.every(Number.isFinite))throw Error('Nonfinite capacitor sample');
      state.samples.push(row);
      if(!state.changed){state.changed=true;s.setExtVoltage('CV_STEP',driveV);}
      if(t>=40e-6)state.done=true;
      if(state.samples.length>=10000)throw Error('Sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },{circuit,initialV,driveV});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__nlcap?.done,null,{timeout:30000});
   const state=await page.locator('#frame').evaluate(frame=>{const w=frame.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;return w.__nlcap;});
   assert.equal(state.error,null);assert.deepEqual(errors,[]);
   const a=state.samples,first=a[0],last=a.at(-1),q0=law.charge(first[2]-first[3]);let qr=0,qc=0,residual=0,kcl=0,steps=true;
   for(let i=1;i<a.length;i++){
    const [t,sup,out,ref,ir,ic]=a[i],delta=t-a[i-1][0];steps&&=delta>0&&delta<=dt*1.001;
    qr+=ir*delta;qc+=ic*delta;
    const dq=law.charge(out-ref)-q0;
    residual=Math.max(residual,Math.abs(qr-dq),Math.abs(qc-dq));
    kcl=Math.max(kcl,Math.abs(ir-ic),Math.abs(ir-(sup-out)/resistance),Math.abs(ref));
   }
   const expected=law.charge(last[2]-last[3])-q0,tol=Math.max(1e-12,Math.abs(expected)*.005);
   const checks={steps,source:Math.abs(first[1]-initialV)<.001&&Math.abs(last[1]-driveV)<.001,settled:Math.abs(first[2]-initialV)<.001&&Math.abs(last[2]-driveV)<.001,charge:residual<=tol,kcl:kcl<1e-7,excitation:Math.abs(expected)>1e-9,coverage:a.length>=40};
   const pass=Object.values(checks).every(Boolean);
   rows.push({dt,direction,checks,expectedC:expected,resistorChargeC:qr,capacitorChargeC:qc,maxResidualC:residual,maxKclA:kcl,samples:a.length,pass});console.log(JSON.stringify(rows.at(-1)));if(!pass)process.exitCode=1;
  }catch(e){rows.push({dt,direction,pass:false,error:String(e.message??e)});console.error(e);process.exitCode=1;}finally{await page.close();}
 }
}finally{await mkdir('test-results',{recursive:true});await writeFile('test-results/nonlinear-capacitance-native.json',JSON.stringify({pass:!process.exitCode,rows},null,2));await browser.close();}
