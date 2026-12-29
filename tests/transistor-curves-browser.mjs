// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {curvePlan,curveCSV} from '../web/transistor-curves.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[];
await context.route('**/*',r=>new URL(r.request().url()).origin===origin||/^(data:|blob:|about:)/.test(r.request().url())?r.continue():r.abort());
try{

 for(const id of ['npn','pnp','nmos','pmos','njfet','pjfet']){
  const points=curvePlan(id,{}, {},{count:3}),group=[];
  for(const p of points){
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
   try{
    await page.goto(base+'/');await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.getElements==='function'&&!document.querySelector('#run')?.disabled);
    const row=await page.evaluate(async p=>{const {acquirePoint}=await import('./transistor-curves.mjs');return acquirePoint(document.querySelector('#frame').contentWindow.CircuitJS1,p);},p);
    rows.push({id,...row});group.push(row);console.log(id,JSON.stringify(row));if(row.status!=='PASS'||errors.length)process.exitCode=1;assert.deepEqual(errors,[]);
   }catch(e){rows.push({id,index:p.index,status:'FAIL',error:String(e.message??e)});console.error(e);process.exitCode=1;}finally{await page.close();}
  }
  if(group.length!==points.length||group.some(x=>x.status!=='PASS')||!(group.at(-1).outputA>group[0].outputA+.0005)){console.error('Transfer acceptance failed '+id);process.exitCode=1;}
 }
}catch(e){console.error(e);process.exitCode=1;}
finally{await mkdir('test-results',{recursive:true});await writeFile('test-results/transistor-curves.json',JSON.stringify({pass:!process.exitCode,rows},null,2));await browser.close();}
