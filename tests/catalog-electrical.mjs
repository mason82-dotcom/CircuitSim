// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({serviceWorkers:'block'});
await context.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===origin||['data:','blob:','about:'].includes(u.protocol)?r.continue():r.abort();});
const results=[];
function near(actual,expected,tolerance,label){
 results.push({label,actual,expected,tolerance,pass:Number.isFinite(actual)&&Math.abs(actual-expected)<=tolerance});
 assert.ok(results.at(-1).pass,label+': '+actual+' expected '+expected+' +/- '+tolerance);
 console.log('PASS',label,actual);
}
async function measure(name){
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
 try{
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame').contentWindow.CircuitJS1?.getElements==='function',null,{timeout:30000});
   const text=await readFile('dist/circuitjs/circuits/'+name,'utf8');
   await page.locator('#frame').evaluate(async(frame,text)=>{
     const s=frame.contentWindow.CircuitJS1;s.setSimRunning(false);await s.importCircuit(text,false);s.setSimRunning(true);
   },text);
   await page.waitForFunction(()=>{const s=document.querySelector('#frame').contentWindow.CircuitJS1;return s.getTime()>=.002;},null,{timeout:30000});
   const data=await page.locator('#frame').evaluate(frame=>{
     const s=frame.contentWindow.CircuitJS1;s.setSimRunning(false);
     return s.getElements().filter(e=>e.getType()==='ResistorElm').map(e=>({v:Math.abs(e.getVoltageDiff()),i:Math.abs(e.getCurrent())}));
   });
   assert.deepEqual(errors,[]);return data;
 }finally{await page.close();}
}
try{
 const ohm=await measure('ohms.txt');assert.equal(ohm.length,2);
 near(ohm[0].v,ohm[1].v,1e-5,'Ohm common voltage');
 assert.ok(ohm[0].v>0.1,'nonzero source');
 near(ohm[0].i,ohm[0].v/100,1e-6,'Ohm 100 ohm');
 near(ohm[1].i,ohm[1].v/1000,1e-6,'Ohm 1 kohm');
 near(ohm[0].i/ohm[1].i,10,.001,'Ohm current ratio');
 const divider=await measure('voltdivide.txt');assert.equal(divider.length,6);
 divider.forEach((v,i)=>{near(v.v,i<2?5:2.5,.005,'Divider R'+(i+1)+' V');near(v.i,i<2?.0005:.00025,1e-6,'Divider R'+(i+1)+' A');});
 const bridge=await measure('wheatstone.txt');assert.equal(bridge.length,4);
 bridge.forEach((v,i)=>{near(v.v,i<2?10/3:5/3,.005,'Bridge R'+(i+1)+' V');near(v.i,(i%2===0?5/300:5/600),1e-5,'Bridge R'+(i+1)+' A');});
 near(bridge[0].v-bridge[1].v,0,.005,'Balanced bridge inferred diagonal voltage');
}catch(e){console.error(e);process.exitCode=1;}
finally{await mkdir('test-results',{recursive:true});await writeFile('test-results/catalog-electrical.json',JSON.stringify({pass:!process.exitCode,results},null,2));await browser.close();}
