// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const require=createRequire(new URL('../.engine/ts/package.json',import.meta.url));
const {chromium}=require('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080';
const b=await chromium.launch({headless:true});
const context=await b.newContext({serviceWorkers:'allow'});
let pass=false;
try{
 let p=await context.newPage();
 await p.goto(base+'/');
 await p.waitForFunction(()=>navigator.serviceWorker.controller!==null,null,{timeout:120000});
 await p.waitForFunction(()=>!document.querySelector('#run').disabled,null,{timeout:30000});
 const n=await p.evaluate(async()=>{const keys=(await caches.keys()).filter(k=>k.startsWith('circuitsim-static-'));const c=await caches.open(keys[0]);return (await c.keys()).length;});
 assert.ok(n>20,'full asset cache');
 await p.close();await context.setOffline(true);
 p=await context.newPage();
 await p.goto(base+'/');
 await p.waitForFunction(()=>!document.querySelector('#run').disabled,null,{timeout:30000});
 p.once('dialog',d=>d.accept());await p.locator('#example').selectOption('dc-divider');
 await p.waitForFunction(()=>!document.querySelector('#example').disabled&&!document.querySelector('#error').textContent);
 await p.locator('#run').click();
 await p.waitForFunction(()=>{const s=document.querySelector('#frame').contentWindow.CircuitJS1;const a=s.getElements().filter(e=>e.getType()==='ResistorElm');return a.length===2&&a.every(e=>Math.abs(Math.abs(e.getVoltageDiff())-5)<.005);},null,{timeout:30000});
 await p.locator('summary').filter({hasText:'Beispielschaltungen'}).click();
 await p.waitForFunction(()=>document.querySelector('#catalog-status').textContent==='Offline-Katalog bereit');
 await p.locator('#catalog-source').selectOption('voltsim');
 await p.locator('#catalog-query').fill('Bandpassfilter');
 assert.equal(await p.locator('.gallery-card[data-id="bandpass.txt"] svg path').count(),2);
 await p.locator('.gallery-fav').click();
 await p.locator('#catalog-source').selectOption('favorites');
 assert.equal(await p.locator('.gallery-card').count(),1);
 await p.waitForFunction(()=>!document.querySelector('.gallery-open').disabled);
 p.once('dialog',d=>d.accept());await p.locator('.gallery-open').click();
 await p.waitForFunction(()=>document.querySelector('#catalog-status').textContent.startsWith('Geladen:'));
 await p.locator('#original-section > summary').click();
 await p.waitForFunction(()=>document.querySelector('#original-status').textContent==='Originalarchiv bereit');
 const raw=Buffer.from([0,255,195,40]);
 await p.locator('#original-file').setInputFiles({name:'offline-original.bin',mimeType:'application/octet-stream',buffer:raw});
 await p.waitForFunction(()=>document.querySelector('#original-status').textContent==='Originaldatei archiviert');
 assert.ok((await p.locator('#original-count').textContent()).startsWith('1 von 1'));
 console.log('PASS offline original archive');
 console.log('PASS offline catalog and upstream example import');
 console.log('PASS offline cold navigation, cached example and simulation',n,'files');pass=true;
}catch(e){console.error(e);process.exitCode=1;}
finally{await mkdir('test-results',{recursive:true});await writeFile('test-results/offline.json',JSON.stringify({pass},null,2));await b.close();}
