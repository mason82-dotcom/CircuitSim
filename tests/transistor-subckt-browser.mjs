// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {makeSubcircuitBench} from '../web/transistor-subckt.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[];
await context.route('**/*',r=>new URL(r.request().url()).origin===origin||/^(data:|blob:|about:)/.test(r.request().url())?r.continue():r.abort());
const cases=[
 {name:'npn-darlington',polarity:1,driveOn:3,driveOff:0,pins:['C','B','E'],type:'TransistorElm',count:2,text:'.SUBCKT DEMO C B E\nQ1 C B MID A\nQ2 C MID E B\nR1 MID E 100k\n.MODEL A NPN (BF=100 RB=10)\n.MODEL B NPN (BF=150 RC=2)\n.ENDS DEMO'},
 {name:'pnp-darlington',polarity:-1,driveOn:3,driveOff:0,pins:['C','B','E'],type:'TransistorElm',count:2,text:'.SUBCKT DEMO C B E\nQ1 C B MID A\nQ2 C MID E B\nR1 MID E 100k\n.MODEL A PNP (BF=100 RB=10)\n.MODEL B PNP (BF=150 RC=2)\n.ENDS DEMO'},
 {name:'nmos-macro',polarity:1,driveOn:4,driveOff:0,pins:['D','G','S'],type:'MosfetElm',count:1,text:'.SUBCKT DEMO D G S\nM1 D G S S A\n.MODEL A NMOS (VTO=2 KP=20m RD=10 RS=2)\n.ENDS DEMO'},
 {name:'pmos-macro',polarity:-1,driveOn:4,driveOff:0,pins:['D','G','S'],type:'MosfetElm',count:1,text:'.SUBCKT DEMO D G S\nM1 D G S S A\n.MODEL A PMOS (VTO=-2 KP=20m RD=10 RS=2)\n.ENDS DEMO'}
];
try{
 for(const c of cases)for(const state of ['off','on']){
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   const b=makeSubcircuitBench(c.text,{outputPin:c.pins[0],controlPin:c.pins[1],commonPin:c.pins[2],polarity:c.polarity,driveV:state==='on'?c.driveOn:c.driveOff});
   await page.goto(base+'/');await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.getElements==='function');
   await page.locator('#frame').evaluate(async(frame,circuit)=>{const s=frame.contentWindow.CircuitJS1;s.setSimRunning(false);await s.importCircuit(circuit,false);frame.contentWindow.__subStart=s.getTime();s.setSimRunning(true);},b.circuit);
   await page.waitForFunction(()=>{const w=document.querySelector('#frame').contentWindow;return w.CircuitJS1.getTime()-w.__subStart>=.005;},null,{timeout:30000});
   const v=await page.locator('#frame').evaluate(frame=>{const s=frame.contentWindow.CircuitJS1;s.setSimRunning(false);return {out:s.getNodeVoltage('OUT'),sup:s.getNodeVoltage('SUP'),ref:s.getNodeVoltage('REF'),types:s.getElements().map(e=>e.getType()),dump:s.exportCircuit()};});
   const current=(v.sup-v.out)*c.polarity/1000;
   const pass=[v.out,v.sup,v.ref,current].every(Number.isFinite)&&Math.abs(v.sup-5*c.polarity)<.001&&Math.abs(v.ref)<.001&&v.types.filter(x=>x===c.type).length===c.count&&v.dump.includes('cs_sub_0')&&(state==='on'?current>.0005:Math.abs(current)<1e-5);
   rows.push({name:c.name,state,currentA:current,outputV:v.out,supplyV:v.sup,pass});console.log(JSON.stringify(rows.at(-1)));assert.ok(pass,JSON.stringify(rows.at(-1)));assert.deepEqual(errors,[]);
  }finally{await page.close();}
 }
}catch(e){console.error(e);process.exitCode=1;}
finally{await mkdir('test-results',{recursive:true});await writeFile('test-results/transistor-subckt.json',JSON.stringify({pass:!process.exitCode,rows},null,2));await browser.close();}
