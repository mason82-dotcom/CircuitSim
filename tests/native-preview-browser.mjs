// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[],errors=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[['ResistorElm',1000],['CapacitorElm',1e-5],['InductorElm',1],['DiodeElm',null],['NTransistorElm',null],['NMosfetElm',null]];
let uiPass=false;
try{
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
 await page.goto(base+'/');await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csConstructPreview==='function'&&!document.querySelector('#run')?.disabled);
 const frame=page.locator('#frame');
 await frame.evaluate(f=>f.contentWindow.CircuitJS1.setSimRunning(false));
 const before=await frame.evaluate(f=>f.contentWindow.CircuitJS1.exportCircuit());
 for(const [id,value] of cases){
  try{
   const p=await frame.evaluate((f,id)=>f.contentWindow.CircuitJS1.csConstructPreview(id,true),id);
   const defaultOK=value===null||p.fields?.some(e=>e.kind==='number'&&e.value===value);
   const pass=typeof p.png==='string'&&p.png.startsWith('data:image/png;base64,')&&!p.drawError&&!p.fieldError&&p.fields.length>0&&defaultOK;
   rows.push({id,posts:p.posts,fieldCount:p.fields?.length,defaultOK,drawError:p.drawError,fieldError:p.fieldError,pass});
  }catch(e){rows.push({id,pass:false,error:String(e.message??e)});}
  console.log(JSON.stringify(rows.at(-1)));
 }
 await page.locator('#native-catalog-jump').click();await page.locator('#native-catalog-refresh').click();
 await page.locator('#native-component-list').selectOption('ResistorElm');
 await page.locator('#native-component-preview').click();
 await page.waitForFunction(()=>{const img=document.querySelector('#native-preview-image');return !img.hidden&&img.complete&&img.naturalWidth>0;},null,{timeout:30000});
 const after=await frame.evaluate(f=>f.contentWindow.CircuitJS1.exportCircuit());
 uiPass=before===after&&(await page.locator('#native-preview-fields').innerText()).includes('1000')&&await page.locator('iframe[title="Separate CircuitJS-Bauteilvorschau"]').count()===1;
}catch(e){console.error(e);process.exitCode=1;}
finally{
 const pass=uiPass&&rows.length===cases.length&&rows.every(r=>r.pass)&&errors.length===0&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-preview.json',JSON.stringify({pass,uiPass,rows,errors,blocked},null,2));await browser.close();
 console.log(JSON.stringify({pass,uiPass,passed:rows.filter(r=>r.pass).length,total:cases.length,errors,blocked}));
 if(!pass)process.exitCode=1;
}
