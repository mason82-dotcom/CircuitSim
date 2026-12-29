// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {families,makeTransistorBench} from '../web/transistor-models.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),results=[];
await context.route('**/*',r=>new URL(r.request().url()).origin===origin||/^(data:|blob:|about:)/.test(r.request().url())?r.continue():r.abort());
try{
 for(const f of families){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   for(const state of ['off','on']){
    await page.goto(base+'/?case='+f.id+'-'+state);await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.getElements==='function');
    const b=makeTransistorBench(f.id,{}, {},state);
    await page.locator('#frame').evaluate(async(frame,circuit)=>{const s=frame.contentWindow.CircuitJS1;s.setSimRunning(false);await s.importCircuit(circuit,false);frame.contentWindow.__benchStart=s.getTime();s.setSimRunning(true);},b.circuit);
    await page.waitForFunction(()=>{const w=document.querySelector('#frame').contentWindow;return w.CircuitJS1.getTime()-w.__benchStart>=.005;},null,{timeout:30000});
    const v=await page.locator('#frame').evaluate(frame=>{const s=frame.contentWindow.CircuitJS1;s.setSimRunning(false);return {out:s.getNodeVoltage('OUT'),sup:s.getNodeVoltage('SUP'),ref:s.getNodeVoltage('REF'),ctrl:s.getNodeVoltage('CTRL'),types:s.getElements().map(e=>e.getType()),dump:s.exportCircuit()};});
    const type=f.kind==='bjt'?'TransistorElm':f.kind==='mos'?'MosfetElm':'JfetElm';
    const current=(v.sup-v.out)*f.polarity/1000;
    const pass=[v.out,v.sup,v.ref,v.ctrl,current].every(Number.isFinite)&&Math.abs(v.sup-b.supplyV)<.001&&Math.abs(v.ref)<.001&&v.types.filter(x=>x===type).length===(f.pair?2:1)&&v.dump.includes('cs_'+f.id)&&(state==='on'?current>.0005:Math.abs(current)<1e-5);
    results.push({family:f.id,state,currentA:current,outputV:v.out,supplyV:v.sup,groundV:v.ref,controlV:v.ctrl,types:v.types,pass});console.log(JSON.stringify(results.at(-1)));
    assert.ok(pass,JSON.stringify(results.at(-1)));
   }
   // A deliberately large output series resistance must limit the branch
   // even in conduction. Compare against the same family without it.
   if(['npn','pnp','nmos','pmos'].includes(f.id)){
    const b=makeTransistorBench(f.id,f.kind==='bjt'?{RC:1000}:{RD:1000});
    await page.locator('#frame').evaluate(async(frame,circuit)=>{const s=frame.contentWindow.CircuitJS1;s.setSimRunning(false);await s.importCircuit(circuit,false);frame.contentWindow.__benchStart=s.getTime();s.setSimRunning(true);},b.circuit);
    await page.waitForFunction(()=>{const w=document.querySelector('#frame').contentWindow;return w.CircuitJS1.getTime()-w.__benchStart>=.005;},null,{timeout:30000});
    const v=await page.locator('#frame').evaluate(frame=>{const s=frame.contentWindow.CircuitJS1;s.setSimRunning(false);return {out:s.getNodeVoltage('OUT'),inner:s.getNodeVoltage('INT_96_1'),sup:s.getNodeVoltage('SUP'),resistors:s.getElements().filter(e=>e.getType()==='ResistorElm').length};});
    const current=(v.sup-v.out)*f.polarity/1000,series=(v.out-v.inner)*f.polarity/1000;
    const pass=[current,series].every(Number.isFinite)&&v.resistors===3&&current>.0005&&current<.00251&&Math.abs(current-series)<1e-7;
    results.push({family:f.id,state:'on-series',currentA:current,seriesA:series,pass});console.log(JSON.stringify(results.at(-1)));assert.ok(pass,JSON.stringify(results.at(-1)));
   }
   assert.deepEqual(errors,[]);
  }finally{await page.close();}
 }
}catch(e){console.error(e);process.exitCode=1;}
finally{await mkdir('test-results',{recursive:true});await writeFile('test-results/transistor-electrical.json',JSON.stringify({pass:!process.exitCode,results},null,2));await browser.close();}
