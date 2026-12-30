// SPDX-License-Identifier: GPL-2.0-or-later
// Phone layout against the real engine: compact header, tab bar, sheet, menu.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const require=createRequire(new URL('../.engine/ts/package.json',import.meta.url));
const {chromium}=require('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080';
const b=await chromium.launch({headless:true}),errors=[],done=[],evidence={};let pass=false;
const ok=name=>{done.push(name);console.log('PASS',name);};
try{
 const context=await b.newContext({viewport:{width:375,height:812},hasTouch:true});
 const p=await context.newPage();
 p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
 const ready=()=>p.waitForFunction(()=>!document.querySelector('#run').disabled&&document.querySelector('#frame').contentWindow.CircuitJS1.getElements().length>0);
 const noOverflow=()=>p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth&&document.documentElement.scrollHeight<=innerHeight);
 const tab=name=>p.locator('#tabs button[data-tab="'+name+'"]');
 const shown=()=>p.evaluate(()=>[...document.querySelectorAll('#panel > [data-tab]')].filter(e=>e.getClientRects().length).map(e=>e.id||e.dataset.tab));
 await p.goto(base+'/');await ready();

 for(const [w,h] of [[375,812],[412,915]]){
  await p.setViewportSize({width:w,height:h});
  const m=await p.evaluate(()=>({header:document.querySelector('header').getBoundingClientRect().height,frame:document.querySelector('#frame').getBoundingClientRect().height,tabs:document.querySelector('#tabs').getBoundingClientRect().bottom,inner:innerHeight,
   small:[...document.querySelectorAll('header button,header select,#tabs button')].filter(e=>e.getClientRects().length).map(e=>e.getBoundingClientRect()).filter(r=>r.width<44||r.height<44).length}));
  evidence[w+'x'+h]=m;
  assert.ok(await noOverflow(),'page overflow at '+w);
  assert.ok(m.header<=64,'header height '+m.header);assert.ok(m.frame>=.75*h,'editor height '+m.frame);
  assert.equal(Math.round(m.tabs),m.inner);assert.equal(m.small,0,'hit targets below 44 px');
 }
 assert.equal(await p.locator('#panel').isVisible(),false);ok('compact header, full editor and 44 px targets at 375 and 412 px');

 // One start/stop control that follows the engine state.
 assert.equal(await p.locator('#pause').isVisible(),false);
 await p.locator('#run').click();await p.locator('#pause').waitFor({state:'visible'});
 assert.equal(await p.locator('#run').isVisible(),false);
 await p.locator('#pause').click();await p.locator('#run').waitFor({state:'visible'});ok('single start/stop control');

 const expected={messen:['messen','scope-section','sweep-section','values-section'],bauteile:['native-catalog-section'],beispiele:['gallery-section'],projekte:['project-section'],labor:['transistor-section','original-section']};
 for(const [name,ids] of Object.entries(expected)){
  await tab(name).click();
  assert.equal(await p.locator('#panel').isVisible(),true);assert.deepEqual(await shown(),ids);
  assert.equal(await tab(name).getAttribute('aria-pressed'),'true');
  assert.ok(await p.evaluate(()=>[...document.querySelectorAll('#panel > details[data-tab]')].filter(e=>e.getClientRects().length).some(e=>e.open)),'no open section in '+name);
  assert.ok(await noOverflow(),'overflow in tab '+name);
 }
 await tab('labor').click();assert.equal(await p.locator('#panel').isVisible(),false);
 await tab('messen').click();await p.locator('#sheet-close').click();assert.equal(await p.locator('#panel').isVisible(),false);
 await tab('messen').click();await p.keyboard.press('Escape');assert.equal(await p.locator('#panel').isVisible(),false);ok('five tabs open and close the sheet');

 // Header menu: file actions and reference circuits.
 assert.equal(await p.locator('#example').isVisible(),false);
 await p.locator('#more-toggle').click();
 for(const id of ['save','load','csv','example'])assert.equal(await p.locator('#'+id).isVisible(),true,id);
 for(const id of ['focus','gallery-jump','native-catalog-jump'])assert.equal(await p.locator('#'+id).isVisible(),false,id);
 await p.locator('#example').selectOption('ac-rms');
 await p.waitForFunction(()=>!document.querySelector('#example').disabled&&document.querySelector('#frame').contentWindow.CircuitJS1.getElements().some(e=>e.getType()==='ResistorElm'));
 assert.equal(await p.locator('#more').isVisible(),false);
 await p.locator('#more-toggle').click();await p.keyboard.press('Escape');assert.equal(await p.locator('#more').isVisible(),false);ok('header menu');

 // Measure in the sheet with the real engine, directly after loading: the list of
 // measuring points must already show the new circuit, not the previous one.
 await tab('messen').click();
 assert.deepEqual(await p.locator('#probe option').allTextContents(),['1 · Spannungsquelle','2 · Leitung','3 · Widerstand','4 · Leitung']);
 assert.equal(await p.locator('#scope-ch1 option').count()>=4,true);
 await p.locator('#probe').selectOption({label:await p.locator('#probe option').filter({hasText:'Widerstand'}).first().textContent()});
 await p.locator('#capture-start').click();
 await p.waitForFunction(()=>document.querySelector('#capture-status').textContent==='Messung abgeschlossen',null,{timeout:65000});
 const rms=Number(await p.locator('#m-rmsV').textContent());assert.ok(Math.abs(rms-10/Math.sqrt(2))<.08,'RMS '+rms);evidence.rms=rms;ok('measurement in the sheet');

 // Save a project, load an example (sheet closes), load the project again.
 await tab('projekte').click();
 await p.locator('#project-name').fill('Handy-Test');await p.locator('#project-save').click();
 await p.waitForFunction(()=>document.querySelector('#project-status').textContent==='Gespeichert');
 await tab('beispiele').click();
 await p.waitForFunction(()=>document.querySelector('#catalog-status').textContent==='Offline-Katalog bereit');
 await p.locator('#catalog-query').fill('Spannungsteiler');
 await p.locator('.gallery-open').first().click();
 await p.locator('#panel').waitFor({state:'hidden'});
 const afterExample=await p.evaluate(()=>document.querySelector('#frame').contentWindow.CircuitJS1.getElements().map(e=>e.getType()).sort().join());
 await tab('projekte').click();await p.locator('#project-list').selectOption('Handy-Test');await p.locator('#project-load').click();
 await p.locator('#panel').waitFor({state:'hidden'});
 assert.notEqual(await p.evaluate(()=>document.querySelector('#frame').contentWindow.CircuitJS1.getElements().map(e=>e.getType()).sort().join()),afterExample);ok('projects and gallery close the sheet after loading');

 // Place a component: the sheet closes so the editor is free.
 await tab('bauteile').click();await p.locator('#native-catalog-refresh').click();
 await p.waitForFunction(()=>document.querySelector('#native-component-list').options.length>100);
 await p.locator('#native-component-list').selectOption('ResistorElm');await p.locator('#native-component-place').click();
 await p.locator('#panel').waitFor({state:'hidden'});ok('component placement closes the sheet');

 // Errors stay visible while the sheet is closed.
 await p.evaluate(()=>{document.querySelector('#error').textContent='Testmeldung';});
 assert.equal(await p.locator('#error').isVisible(),true);assert.ok(await noOverflow());
 await p.evaluate(()=>{document.querySelector('#error').textContent='';});ok('messages outside the sheet');

 // A tap in the editor closes the menu. Kept after the measurement: editor input may
 // re-analyze the circuit, which discards a running capture by design.
 await p.locator('#more-toggle').click();await p.locator('#more').waitFor({state:'visible'});
 await p.locator('#frame').tap({position:{x:40,y:300}});await p.locator('#more').waitFor({state:'hidden'});ok('editor tap closes the menu');

 // Phone in landscape: sheet at the side, still no overflow.
 await p.setViewportSize({width:812,height:375});await tab('messen').click();
 const land=await p.evaluate(()=>{const r=document.querySelector('#panel').getBoundingClientRect();return {left:r.left,width:r.width,top:r.top,inner:innerWidth};});
 evidence.landscape=land;assert.ok(land.left>300&&land.width<=380&&await noOverflow());await p.keyboard.press('Escape');ok('landscape side sheet');

 // Wide layout unchanged: side panel with every section, no tab bar or menu button.
 await p.setViewportSize({width:1280,height:800});
 assert.equal(await p.locator('#tabs').isVisible(),false);assert.equal(await p.locator('#more-toggle').isVisible(),false);
 assert.equal(await p.locator('#panel').isVisible(),true);assert.equal((await shown()).length,9);
 for(const id of ['run','pause','save','load','csv','example','focus','gallery-jump','native-catalog-jump'])assert.equal(await p.locator('#'+id).isVisible(),true,id);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));ok('wide layout unchanged at 1280 px');
 assert.deepEqual(errors,[]);pass=true;
}catch(e){
 console.error(e);process.exitCode=1;
 // Evidence for a failed run: visible state instead of a bare timeout.
 try{const p=b.contexts()[0]?.pages()[0];if(p){evidence.failure=await p.evaluate(()=>{const t=id=>document.getElementById(id)?.textContent,s=document.querySelector('#frame').contentWindow.CircuitJS1;return {capture:t('capture-status'),error:t('error'),status:t('status'),project:t('project-status'),catalog:t('catalog-status'),time:s?.getTime(),running:s?.isRunning(),sheet:document.body.className};});await p.screenshot({path:'test-results/mobile-ui-failure.png'});}}catch{/* page already gone */}
}
finally{await mkdir('test-results',{recursive:true});await writeFile('test-results/mobile-ui-browser.json',JSON.stringify({pass,done,evidence,errors},null,2));await b.close();}
