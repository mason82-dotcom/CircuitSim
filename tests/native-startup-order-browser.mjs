// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[],errors=[];
const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept().catch(e=>errors.push(String(e))));
function gate(){
 let open,seen;const release=new Promise(r=>open=r),requested=new Promise(r=>seen=r);
 return {release,requested,open,seen};
}
const list=gate(),example=gate();
await context.route('**/*',async r=>{
 const url=new URL(r.request().url());
 if(url.origin!==origin&&!/^(data:|blob:|about:)/.test(url.href)){blocked.push(url.href);return r.abort();}
 if(url.pathname.endsWith('/setuplist.txt')){list.seen();await list.release;}
 if(url.pathname.endsWith('/circuits/lrc.txt')){example.seen();await example.release;}
 return r.continue();
});
const requested=async(g,name)=>{
 let timer;
 try{await Promise.race([g.requested,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(name+' request not observed')),30000);})]);}
 finally{clearTimeout(timer);}
};
const readiness=()=>page.evaluate(()=>{
 const s=document.querySelector('#frame')?.contentWindow?.CircuitJS1;
 return {api:typeof s?.getElements==='function',runDisabled:document.querySelector('#run')?.disabled,exampleDisabled:document.querySelector('#example')?.disabled};
});
try{
 await page.goto(base+'/',{waitUntil:'commit'});
 await requested(list,'setup list');await page.locator('#run').waitFor();
 // The route remains blocked, independently of the browser startup speed.
 await page.waitForTimeout(500);
 const a=await readiness();
 rows.push({name:'setup-list-not-ready',actual:a,pass:!a.api&&a.runDisabled===true&&a.exampleDisabled===true});
 list.open();await requested(example,'default example');await page.waitForTimeout(500);
 const b=await readiness();
 rows.push({name:'default-example-not-ready',actual:b,pass:!b.api&&b.runDisabled===true&&b.exampleDisabled===true});
 example.open();
 await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.getElements==='function'&&!document.querySelector('#run')?.disabled,null,{timeout:30000});
 const first=await page.evaluate(()=>document.querySelector('#frame').contentWindow.CircuitJS1.getElements().map(e=>e.getType()));
 rows.push({name:'default-loaded-before-ready',actual:first,pass:first.includes('InductorElm')&&first.includes('CapacitorElm')});
 // Real editor replacement immediately after readiness, not a sleep/retry
 // around an import. The default asynchronous request has already finished.
 await page.locator('#example').selectOption('dc-divider');
 await page.waitForFunction(()=>{
  const s=document.querySelector('#frame').contentWindow.CircuitJS1,a=s.getElements();
  return !document.querySelector('#run').disabled&&a.filter(e=>e.getType()==='ResistorElm').length===2&&!a.some(e=>['InductorElm','CapacitorElm','SwitchElm'].includes(e.getType()));
 },null,{timeout:30000});
 await page.locator('#run').click();
 await page.waitForFunction(()=>{
  const s=document.querySelector('#frame').contentWindow.CircuitJS1,a=s.getElements().filter(e=>e.getType()==='ResistorElm');
  return a.length===2&&a.every(e=>Math.abs(Math.abs(e.getVoltageDiff())-5)<.005);
 },null,{timeout:30000});
 await page.waitForTimeout(500);
 const final=await page.evaluate(()=>{
  const s=document.querySelector('#frame').contentWindow.CircuitJS1;
  return {types:s.getElements().map(e=>e.getType()),drops:s.getElements().filter(e=>e.getType()==='ResistorElm').map(e=>Math.abs(e.getVoltageDiff()))};
 });
 rows.push({name:'explicit-divider-not-overwritten',actual:final,pass:final.drops.length===2&&final.drops.every(v=>Math.abs(v-5)<.005)&&!final.types.some(t=>['InductorElm','CapacitorElm','SwitchElm'].includes(t))});
}catch(e){rows.push({name:'startup-order',pass:false,error:String(e.message??e)});}
finally{
 list.open();example.open();
 const pass=rows.length===4&&rows.every(r=>r.pass)&&errors.length===0&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-startup-order.json',JSON.stringify({pass,rows,errors,blocked},null,2));
 console.log(JSON.stringify({pass,rows,errors,blocked}));await browser.close();if(!pass)process.exitCode=1;
}
