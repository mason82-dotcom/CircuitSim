// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {makeTransistorBench} from '../web/transistor-models.mjs';
import {summarizeGateCharge} from '../web/transistor-capacitance.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[];
await context.route('**/*',r=>new URL(r.request().url()).origin===origin||/^(data:|blob:|about:)/.test(r.request().url())?r.continue():r.abort());
try{
 for(const id of ['nmos','pmos']){
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   const p={CGS:100e-9,CGD:20e-9,CDS:10e-9},b=makeTransistorBench(id,p,{},'off'),polarity=b.family.polarity;
   const circuit=b.circuit.replace(/<R x="320 64 320 32"[^>]*\/>/,'<ExtVoltage x="320 64 320 32" f="0" wf="1" maxv="0" nm="GATE_STEP"/>');
   assert.notEqual(circuit,b.circuit,'Drive source replacement missing');
   await page.goto(base+'/');await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.getElements==='function');
   await page.locator('#frame').evaluate(async(frame,{circuit,polarity})=>{
    const w=frame.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);await s.importCircuit(circuit,false);s.setExtVoltage('GATE_STEP',0);
    const es=s.getElements(),res=es.filter(e=>e.getType()==='ResistorElm');if(res.length!==2||!es.some(e=>e.getType()==='ExtVoltageElm')||!es.some(e=>e.getType()==='CapacitorElm'))throw Error('Charge bench import mismatch');
    const start=s.getTime(),state={samples:[],last:-Infinity,changed:false,done:false,error:null};w.__charge=state;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime()-start;if(t<=state.last)return;state.last=t;
      if(t<.001)return;
      const v=n=>s.getNodeVoltage(n);
      const row=[t,v('DRIVE'),v('CTRL'),v('OUT'),v('REF'),res[1].getCurrent()];
      if(!row.every(Number.isFinite))throw Error('Nonfinite charge sample');
      state.samples.push(row);
      if(!state.changed){state.changed=true;s.setExtVoltage('GATE_STEP',5*polarity);}
      if(t>=.004)state.done=true;
      if(state.samples.length>=20000)throw Error('Charge sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },{circuit,polarity});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__charge?.done,null,{timeout:30000});
   const state=await page.locator('#frame').evaluate(frame=>{const w=frame.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__charge;});
   assert.equal(state.error,null);assert.deepEqual(errors,[]);
   const result=summarizeGateCharge(state.samples,{...p,polarity,driveOhm:b.driveOhm,maxStep:2.5e-6});
   const source={initialV:state.samples[0][1],finalV:state.samples.at(-1)[1]};
   const sourceOK=Math.abs(source.initialV)<.001&&Math.abs(source.finalV-5*polarity)<.001;
   const pass=sourceOK&&result.status==='PASS'&&result.gateSwingV>4.9&&result.drainSwingV< -4;
   rows.push({id,...result,source,sourceOK,pass});console.log(JSON.stringify(rows.at(-1)));if(!pass)process.exitCode=1;
  }catch(e){rows.push({id,pass:false,error:String(e.message??e)});console.error(e);process.exitCode=1;}finally{await page.close();}
 }
}finally{await mkdir('test-results',{recursive:true});await writeFile('test-results/transistor-charge.json',JSON.stringify({pass:!process.exitCode,rows},null,2));await browser.close();}
