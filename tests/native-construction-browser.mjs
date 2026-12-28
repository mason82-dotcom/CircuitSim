// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
let count=0;
try{
 const page=await context.newPage();let errors=[],dialogs=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{dialogs.push(d.message());d.dismiss().catch(()=>{});});
 await page.goto(base+'/');await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csConstructPreview==='function'&&!document.querySelector('#run')?.disabled);
 const frame=page.locator('#frame'),catalog=await frame.evaluate(f=>f.contentWindow.CircuitJS1.csCatalog());count=catalog.components.length;
 await frame.evaluate(f=>f.contentWindow.CircuitJS1.csAuditComponents());
 for(const {id} of catalog.components){
  errors=[];dialogs=[];
  try{
   const result=await frame.evaluate(async(f,id)=>{
    const s=f.contentWindow.CircuitJS1;
    s.setSimRunning(false);
    const before=s.exportCircuit(),preview=await s.csConstructPreview(id);
    const untouched=before===s.exportCircuit();
    await s.importCircuit(preview.xml,false);s.setSimRunning(false);
    const out=s.exportCircuit(),doc=new f.contentWindow.DOMParser().parseFromString(out,'application/xml');
    const tags=Array.from(doc.documentElement.children).map(e=>e.tagName);
    // Upstream CC2NegElm.getDumpClass() is CC2Elm. The canonical
    // serialized tag is CC2 and ga=-1 must survive, not merely the class name.
    const expectedTag=id==='CC2NegElm'?'CC2':preview.tag;
    const raw=new f.contentWindow.DOMParser().parseFromString(preview.xml,'application/xml');
    const beforeGain=raw.documentElement.querySelector(preview.tag)?.getAttribute('ga')??null;
    const afterGain=doc.documentElement.querySelector(expectedTag)?.getAttribute('ga')??null;
    const gainOK=id==='CC2NegElm'?beforeGain==='-1'&&afterGain==='-1':id==='CC2Elm'?beforeGain==='1'&&afterGain==='1':true;
    return {tag:preview.tag,expectedTag,posts:preview.posts,untouched,roundtrip:tags.includes(expectedTag)&&gainOK,types:s.getElements().map(e=>e.getType()),tags,beforeGain,afterGain,gainOK};
   },id);
   const pass=result.untouched&&result.roundtrip&&result.types.length>0&&Number.isInteger(result.posts)&&result.posts>=0&&errors.length===0&&dialogs.length===0;
   rows.push({id,...result,errors:[...errors],dialogs:[...dialogs],pass});
  }catch(e){rows.push({id,pass:false,error:String(e.message??e),errors:[...errors],dialogs:[...dialogs]});}
  console.log(JSON.stringify(rows.at(-1)));
 }
}catch(e){console.error(e);process.exitCode=1;}
finally{
 const summary={expected:count,passed:rows.filter(r=>r.pass).length,failed:rows.filter(r=>!r.pass).length,blocked,rows};
 summary.pass=count>0&&rows.length===count&&summary.failed===0&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-construction.json',JSON.stringify(summary,null,2));await browser.close();
 console.log(JSON.stringify({expected:count,passed:summary.passed,failed:summary.failed,blocked:blocked.length}));
 if(!summary.pass)process.exitCode=1;
}
