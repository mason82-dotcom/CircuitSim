// SPDX-License-Identifier: GPL-2.0-or-later
// Independent circuit-law checks for linear SPICE controlled sources.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {makeSubcircuitBench} from '../web/transistor-subckt.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[];
await context.route('**/*',r=>new URL(r.request().url()).origin===origin||/^(data:|blob:|about:)/.test(r.request().url())?r.continue():r.abort());
const cases=[
 {name:'vcvs',source:'E1 C E B E 0.5',type:'VCVSElm',voltage:1.5,ctrl:3},
 {name:'vccs',source:'G1 C E B E 1m',type:'VCCSElm',voltage:2,ctrl:3},
 {name:'vccs-negative',source:'G1 C E B E -0.5m',type:'VCCSElm',voltage:6.5,ctrl:3},
 {name:'cccs',source:'V1 B MID 0\nR1 MID E 10k\nF1 C E V1 10',type:'CCCSElm',voltage:3.5,ctrl:1.5},
 {name:'cccs-reversed-sense',source:'V1 MID B 0\nR1 MID E 10k\nF1 C E V1 10',type:'CCCSElm',voltage:6.5,ctrl:1.5},
 {name:'ccvs',source:'V1 B MID 0\nR1 MID E 10k\nH1 C E V1 10k',type:'CCVSElm',voltage:1.5,ctrl:1.5},
 {name:'behavior-voltage-square',source:'B1 C E V={0.5*V(B,E)*V(B,E)}',type:'VCVSElm',voltage:4.5,ctrl:3},
 {name:'behavior-current-clamped',source:'B1 C E I={1m*max(0,V(B,E)-1)}',type:'VCCSElm',voltage:3,ctrl:3},
 {name:'behavior-current-negative',source:'B1 C E I={-0.5m*abs(V(E,B))}',type:'VCCSElm',voltage:6.5,ctrl:3}
];
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   // A cutoff NPN keeps this within the semiconductor-macro importer.
   // Its leakage is negligible compared with the mA reference currents.
   const text=['.SUBCKT DEMO C B E','Q1 C E E A',c.source,'.MODEL A NPN (BF=100)','.ENDS'].join('\n');
   const b=makeSubcircuitBench(text,{outputPin:'C',controlPin:'B',commonPin:'E',polarity:1,driveV:3,supplyV:5,loadOhm:1000,driveOhm:10000});
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.getElements==='function');
   await page.locator('#frame').evaluate(async(frame,circuit)=>{
    const w=frame.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);await s.importCircuit(circuit,false);
    const start=s.getTime();w.__controlledResult=null;
    s.ontimestep=()=>{if(s.getTime()-start<.005||w.__controlledResult)return;
     w.__controlledResult={out:s.getNodeVoltage('OUT'),sup:s.getNodeVoltage('SUP'),ref:s.getNodeVoltage('REF'),ctrl:s.getNodeVoltage('CTRL'),types:s.getElements().map(e=>e.getType())};
    };s.setSimRunning(true);
   },b.circuit);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__controlledResult!==null,null,{timeout:30000});
   const v=await page.locator('#frame').evaluate(frame=>{const w=frame.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__controlledResult;});
   const pass=[v.out,v.sup,v.ref,v.ctrl].every(Number.isFinite)&&Math.abs(v.sup-5)<.001&&Math.abs(v.ref)<.001&&Math.abs(v.out-c.voltage)<.005&&Math.abs(v.ctrl-c.ctrl)<.005&&v.types.filter(x=>x===c.type).length===1&&!v.types.includes('VoltageElm')&&errors.length===0;
   rows.push({name:c.name,expectedV:c.voltage,actualV:v.out,expectedCtrl:c.ctrl,actualCtrl:v.ctrl,types:v.types,errors,pass});console.log(JSON.stringify(rows.at(-1)));
   if(!pass)process.exitCode=1;
  }catch(e){rows.push({name:c.name,pass:false,error:String(e.message??e)});console.error(e);process.exitCode=1;}finally{await page.close();}
 }
}catch(e){console.error(e);process.exitCode=1;}
finally{await mkdir('test-results',{recursive:true});await writeFile('test-results/transistor-controlled.json',JSON.stringify({pass:!process.exitCode,rows},null,2));await browser.close();}
