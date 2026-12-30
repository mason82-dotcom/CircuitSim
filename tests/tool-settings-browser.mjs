// SPDX-License-Identifier: GPL-2.0-or-later
// Oscilloscope and sweep settings survive a restart; damaged entries fall back to the defaults.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const require=createRequire(new URL('../.engine/ts/package.json',import.meta.url));
const {chromium}=require('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080';
const b=await chromium.launch({headless:true}),errors=[],done=[],evidence={};let pass=false;
const ok=name=>{done.push(name);console.log('PASS',name);};
const lowpass=`<cir f="1" ts="0.000005" ic="10.20027730826997" cb="50" pb="50" vr="5" mts="5e-11">
  <v x="96 240 96 80" f="0" wf="1" fr="50" maxv="1"/>
  <r x="96 80 240 80" f="0" r="1000"/>
  <c x="240 80 240 240" f="0" c="0.000001" iv="0" sr="0"/>
  <w x="240 240 96 240" f="0"/>
  <g x="96 240 96 272" f="0"/>
</cir>
`;
try{
 const p=await (await b.newContext({viewport:{width:1280,height:900}})).newPage();
 p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
 const ready=()=>p.waitForFunction(()=>!document.querySelector('#run').disabled&&document.querySelector('#frame').contentWindow.CircuitJS1.getElements().length>0);
 const load=async text=>{await p.locator('#file').setInputFiles({name:'test.xml',mimeType:'text/xml',buffer:Buffer.from(text)});await ready();};
 const values=ids=>p.evaluate(ids=>Object.fromEntries(ids.map(id=>{const e=document.getElementById(id);return [id,e.type==='checkbox'?e.checked:e.value];})),ids);
 const set=(id,v)=>p.locator('#'+id).evaluate((e,v)=>{e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));},v);
 const SCOPE=['scope-ms','scope-mode','scope-level','scope-pre','scope-cursor-on','scope-cursor-a','scope-cursor-b'];
 const SWEEP=['sweep-kind','sweep-from','sweep-to','sweep-points','sweep-scale','sweep-quantity','sweep-settle','sweep-window','sweep-stat'];
 await p.goto(base+'/');await ready();
 assert.deepEqual(await values(SCOPE),{'scope-ms':'40','scope-mode':'immediate','scope-level':'0','scope-pre':'0','scope-cursor-on':false,'scope-cursor-a':'250','scope-cursor-b':'750'});

 await load(lowpass);
 await p.locator('#scope-section').evaluate(e=>e.open=true);
 await set('scope-ms',25);await p.locator('#scope-mode').selectOption('falling');await set('scope-level',0.5);await set('scope-pre',30);
 await p.locator('#scope-cursor-on').check();await set('scope-cursor-a',100);await set('scope-cursor-b',640);
 await p.locator('#sweep-section').evaluate(e=>e.open=true);
 await p.waitForFunction(()=>document.querySelector('#sweep-target').options.length===4);
 // Resistance of element 2, own range.
 await p.locator('#sweep-target').selectOption({index:2});
 assert.match(await p.locator('#sweep-target').evaluate(e=>e.selectedOptions[0].textContent),/Widerstand 1 kΩ/);
 await set('sweep-from',220);await set('sweep-to',4700);await set('sweep-points',9);await p.locator('#sweep-scale').selectOption('lin');
 await p.locator('#sweep-quantity').selectOption('current');await set('sweep-settle',5);await set('sweep-window',7.5);await p.locator('#sweep-stat').selectOption('rms');
 const scope=await values(SCOPE),sweep=await values(SWEEP);
 evidence.stored=await p.evaluate(()=>({scope:localStorage.getItem('circuitsim.scope.v1'),sweep:localStorage.getItem('circuitsim.sweep.v1')}));
 assert.match(evidence.stored.sweep,/"rangeFor":"param:r"/);

 await p.reload();await ready();
 assert.deepEqual(await values(SCOPE),scope);
 assert.deepEqual(await values(SWEEP),sweep);
 assert.equal(await p.locator('#scope-pre').isDisabled(),false);
 ok('settings are back after a restart');

 // The start circuit offers a resistor first: the remembered resistance range fits and stays.
 await p.locator('#sweep-section').evaluate(e=>e.open=true);
 await p.waitForFunction(()=>document.querySelector('#sweep-target').options.length>0);
 const first=await p.locator('#sweep-target').evaluate(e=>e.selectedOptions[0].textContent);
 evidence.first=first;
 if(/· Widerstand [\d.]/.test(first))assert.deepEqual(await values(['sweep-from','sweep-to','sweep-points','sweep-scale']),{'sweep-from':'220','sweep-to':'4700','sweep-points':'9','sweep-scale':'lin'});
 // Another kind of parameter gets a fresh proposal, and that is what is remembered next.
 await load(lowpass);await p.waitForFunction(()=>document.querySelector('#sweep-target').options.length===4);
 await p.locator('#sweep-target').selectOption({index:3});
 assert.match(await p.locator('#sweep-target').evaluate(e=>e.selectedOptions[0].textContent),/Kapazität 1 µF/);
 assert.deepEqual(await values(['sweep-from','sweep-to','sweep-scale']),{'sweep-from':'1e-7','sweep-to':'0.00001','sweep-scale':'log'});
 assert.match(await p.evaluate(()=>localStorage.getItem('circuitsim.sweep.v1')),/"rangeFor":"param:c"/);
 assert.equal((await values(['sweep-settle']))['sweep-settle'],'5');
 ok('range is reused only for the same kind of parameter');

 // Bode range survives too.
 await p.locator('#sweep-kind').selectOption('bode');await set('sweep-from',20);await set('sweep-to',20000);await set('sweep-points',16);
 await p.reload();await ready();
 await p.locator('#sweep-section').evaluate(e=>e.open=true);
 assert.equal((await values(['sweep-kind']))['sweep-kind'],'bode');assert.equal(await p.locator('#sweep-settle').isVisible(),false);
 await load(lowpass);await p.waitForFunction(()=>document.querySelector('#sweep-target').options.length===1);
 assert.deepEqual(await values(['sweep-from','sweep-to','sweep-points']),{'sweep-from':'20','sweep-to':'20000','sweep-points':'16'});
 ok('Bode range is remembered');

 // Damaged and out-of-range entries are ignored field by field.
 await p.evaluate(()=>{localStorage.setItem('circuitsim.scope.v1','{"scope-ms":99999,"scope-mode":"sideways","scope-pre":45,"scope-cursor-on":"yes"}');localStorage.setItem('circuitsim.sweep.v1','{not json');});
 await p.reload();await ready();
 assert.deepEqual(await values(SCOPE),{'scope-ms':'40','scope-mode':'immediate','scope-level':'0','scope-pre':'45','scope-cursor-on':false,'scope-cursor-a':'250','scope-cursor-b':'750'});
 assert.deepEqual(await values(['sweep-kind','sweep-points','sweep-settle','sweep-stat']),{'sweep-kind':'param','sweep-points':'21','sweep-settle':'20','sweep-stat':'mean'});
 assert.equal(await p.locator('#error').textContent(),'');
 ok('damaged entries fall back to the defaults');
 assert.deepEqual(errors,[]);pass=true;
}catch(e){
 console.error(e);process.exitCode=1;
 try{const p=b.contexts()[0]?.pages()[0];if(p)evidence.failure=await p.evaluate(()=>({scope:localStorage.getItem('circuitsim.scope.v1'),sweep:localStorage.getItem('circuitsim.sweep.v1'),error:document.getElementById('error')?.textContent}));}catch{}
}
finally{await mkdir('test-results',{recursive:true});await writeFile('test-results/tool-settings-browser.json',JSON.stringify({pass,done,evidence,errors},null,2));await b.close();}
