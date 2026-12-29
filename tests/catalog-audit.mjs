// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const catalog=JSON.parse(await readFile('dist/example-catalog.json','utf8'));
if(catalog.annotationLocalization?.language!=='de'||catalog.annotationLocalization.files!==catalog.items.length||!catalog.items.every(x=>x.annotationLanguage==='de'&&/^[a-f0-9]{64}$/.test(x.originalSha256)&&x.annotationReview))throw Error('Missing German example localization provenance');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080';
const origin=new URL(base).origin,results=[];
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({serviceWorkers:'block'});
await context.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===origin||['data:','blob:','about:'].includes(u.protocol)?r.continue():r.abort();});
let page=null,errors=[],dialogs=[];
async function open(){
 if(page)await page.close();
 errors=[];dialogs=[];page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 page.on('dialog',d=>{dialogs.push(d.message());d.dismiss().catch(()=>{});});
 await page.goto(base+'/');
 await page.waitForFunction(()=>typeof document.querySelector('#frame').contentWindow.CircuitJS1?.getElements==='function',null,{timeout:30000});
}
try{
 await open();
 for(const x of catalog.items){
   const rec={id:x.id,source:x.source,listed:x.listed,category:x.category,status:'FAIL'};
   try{
     const raw=await readFile('dist/'+x.path);
     if(createHash('sha256').update(raw).digest('hex')!==x.sha256)throw Error('hash mismatch');
     errors.length=0;dialogs.length=0;
     const result=await page.locator('#frame').evaluate(async(frame,text)=>{
       const s=frame.contentWindow.CircuitJS1;s.setSimRunning(false);
       await Promise.race([s.importCircuit(text,false),new Promise((_,reject)=>setTimeout(()=>reject(Error('import timeout')),12000))]);
       s.setSimRunning(false);
       const elements=s.getElements(),types={};
       for(const e of elements){const t=e.getType();types[t]=(types[t]||0)+1;}
       return {count:elements.length,types,exportBytes:new TextEncoder().encode(s.exportCircuit()).length};
     },raw.toString('utf8'));
     Object.assign(rec,result,{errors:[...errors],dialogs:[...dialogs]});
     if(errors.length||dialogs.length)throw Error('Engine error or modal dialog');
     if(!result.count&&x.id!=='blank.txt')throw Error('No elements returned');
     if(!result.exportBytes)throw Error('Empty export');
     rec.status='IMPORT_PASS';
   }catch(e){rec.error=String(e);await open();}
   results.push(rec);console.log(rec.status,rec.id,rec.count??'',rec.error??'');
 }
}finally{
 await mkdir('test-results',{recursive:true});
 const failures=results.filter(r=>r.status!=='IMPORT_PASS');
 await writeFile('test-results/catalog-audit.json',JSON.stringify({upstreamCommit:catalog.upstreamCommit,annotationLocalization:catalog.annotationLocalization,expected:catalog.items.length,checked:results.length,passed:results.length-failures.length,failures:failures.length,results},null,2));
 await browser.close();
 if(results.length!==catalog.items.length||failures.length)process.exitCode=1;
}
