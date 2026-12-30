// SPDX-License-Identifier: GPL-2.0-or-later
// Automatic safety copy against the real engine: edit, reload, restore, discard.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const require=createRequire(new URL('../.engine/ts/package.json',import.meta.url));
const {chromium}=require('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080';
const b=await chromium.launch({headless:true}),errors=[],done=[];let pass=false;
const ok=name=>{done.push(name);console.log('PASS',name);};
try{
 const p=await (await b.newContext({viewport:{width:412,height:915}})).newPage();
 p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
 const ready=()=>p.waitForFunction(()=>!document.querySelector('#run').disabled&&document.querySelector('#frame').contentWindow.CircuitJS1.getElements().length>0);
 const types=()=>p.evaluate(()=>document.querySelector('#frame').contentWindow.CircuitJS1.getElements().map(e=>e.getType()).sort().join());
 const stored=()=>p.evaluate(()=>localStorage.getItem('circuitsim.autosave.v1'));
 await p.goto(base+'/');await ready();const start=await types();
 await p.locator('#run').click();await p.waitForTimeout(6000);
 assert.equal(await stored(),null);await p.reload();await ready();
 assert.equal(await p.locator('#recovery').isHidden(),true);ok('untouched start circuit is not offered');

 // Real editor change: drag a new resistor into the native editor.
 // The reloaded editor starts stopped.
 const f=p.locator('#frame');await f.evaluate(async e=>{await e.contentWindow.CircuitJS1.csPrepareComponent('ResistorElm');});
 const box=await f.boundingBox();
 await p.mouse.move(box.x+150,box.y+430);await p.mouse.down();await p.mouse.move(box.x+230,box.y+430,{steps:5});await p.mouse.up();
 await p.waitForFunction(()=>localStorage.getItem('circuitsim.autosave.v1')!==null,null,{timeout:12000});
 const edited=await types();assert.notEqual(edited,start);ok('editor change is stored');

 await p.reload();await ready();assert.equal(await types(),start);
 await p.locator('#recovery').waitFor({state:'visible'});
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await p.locator('#recovery-restore').click();await p.locator('#recovery').waitFor({state:'hidden'});
 assert.equal(await types(),edited);assert.ok(await stored());ok('restore after reload');

 // Closing right after an import: no timer, only the page lifecycle events.
 await p.locator('#more-toggle').click();await p.locator('#example').selectOption('rc-charge');
 await p.waitForFunction(()=>!document.querySelector('#example').disabled&&document.querySelector('#frame').contentWindow.CircuitJS1.getElements().some(e=>e.getType()==='CapacitorElm'));
 const rc=await types();await p.reload();await ready();
 await p.locator('#recovery-restore').click();await p.locator('#recovery').waitFor({state:'hidden'});
 assert.equal(await types(),rc);ok('page close stores the latest circuit');

 await p.reload();await ready();await p.locator('#recovery-discard').click();
 await p.reload();await ready();assert.equal(await p.locator('#recovery').isHidden(),true);ok('discard is permanent');

 // Storage full: visible message instead of silent loss.
 await p.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException('voll','QuotaExceededError');};});
 await p.locator('#more-toggle').click();await p.locator('#example').selectOption('dc-divider');
 await p.waitForFunction(()=>document.querySelector('#recovery-status').textContent.startsWith('Automatische Sicherung nicht möglich'),null,{timeout:12000});ok('storage failure is reported');
 assert.deepEqual(errors,[]);pass=true;
}catch(e){console.error(e);process.exitCode=1;}
finally{await mkdir('test-results',{recursive:true});await writeFile('test-results/recovery-browser.json',JSON.stringify({pass,done,errors},null,2));await b.close();}
