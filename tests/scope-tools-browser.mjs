// SPDX-License-Identifier: GPL-2.0-or-later
// Oscilloscope against the real engine: pre-trigger, time cursors, continuous run.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
const require=createRequire(new URL('../.engine/ts/package.json',import.meta.url));
const {chromium}=require('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080';
const b=await chromium.launch({headless:true}),errors=[],done=[],evidence={};let pass=false;
const ok=name=>{done.push(name);console.log('PASS',name);};
const near=(a,e,tol,what)=>assert.ok(Math.abs(a-e)<=tol,what+': '+a+' statt '+e);
try{
 const p=await (await b.newContext({viewport:{width:1280,height:900},acceptDownloads:true})).newPage();
 p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
 const status=()=>p.locator('#scope-status').textContent();
 const data=()=>p.locator('#scope-cursor').evaluate(e=>({...e.dataset,text:e.textContent}));
 const slide=(id,v)=>p.locator(id).evaluate((e,v)=>{e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}));},v);
 await p.goto(base+'/');
 await p.waitForFunction(()=>!document.querySelector('#run').disabled&&document.querySelector('#frame').contentWindow.CircuitJS1.getElements().length>0);
 // 50 Hz, 10 V amplitude across 1 kOhm.
 await p.locator('#example').selectOption('ac-rms');
 await p.waitForFunction(()=>[...document.querySelector('#scope-ch1').options].filter(o=>o.textContent.includes('Widerstand')).length===1);
 await p.locator('#scope-section').evaluate(e=>e.open=true);
 await p.locator('#scope-ch1').selectOption(await p.locator('#scope-ch1 option').filter({hasText:'Widerstand'}).first().getAttribute('value'));
 assert.equal(await p.locator('#scope-pre').isDisabled(),true);
 await p.locator('#scope-mode').selectOption('rising');await p.locator('#scope-level').fill('0');
 assert.equal(await p.locator('#scope-pre').isDisabled(),false);
 await p.locator('#scope-ms').fill('40');await p.locator('#scope-pre').fill('25');
 assert.equal(await p.locator('#scope-cursor-a').isDisabled(),true);

 await p.locator('#scope-start').click();
 await p.waitForFunction(()=>document.querySelector('#scope-status').textContent==='Oszilloskopaufnahme abgeschlossen',null,{timeout:65000});
 assert.match(await p.locator('#scope-meta').textContent(),/davon 10\.000 ms vor dem Trigger/);
 const [file]=await Promise.all([p.waitForEvent('download'),p.locator('#scope-csv').click()]);
 const rows=(await readFile(await file.path(),'utf8')).trim().split(/\r?\n/).slice(1).map(r=>r.split(',').map(Number));
 near(rows[0][0],-.01,1e-9,'window start');near(rows.at(-1)[0],.03,1e-9,'window end');
 const zero=rows.find(r=>r[0]===0);assert.ok(zero,'trigger sample at t = 0');assert.equal(zero[1],0);
 // A quarter period before the rising edge the sine is at its negative peak, a quarter after at the positive one.
 const before=rows.filter(r=>r[0]<0);
 const at=t=>rows.reduce((m,x)=>Math.abs(x[0]-t)<Math.abs(m[0]-t)?x:m)[1];
 assert.ok(before.length>100,'history samples '+before.length);
 near(at(-.005),-10,.02,'peak before trigger');near(at(.005),10,.02,'peak after trigger');
 evidence.pretrigger={rows:rows.length,before:before.length,first:rows[0],last:rows.at(-1)};
 ok('pretrigger keeps a quarter of the window before the edge');

 await p.locator('#scope-cursor-on').check();
 assert.equal(await p.locator('#scope-cursor-a').isDisabled(),false);
 await slide('#scope-cursor-a',125);await slide('#scope-cursor-b',375);
 let d=await data();
 near(Number(d.ta),-.005,1e-9,'cursor A time');near(Number(d.tb),.005,1e-9,'cursor B time');
 near(JSON.parse(d.a)[0],-10,.02,'cursor A value');near(JSON.parse(d.b)[0],10,.02,'cursor B value');
 near(Number(d.dt),.01,1e-9,'dt');near(Number(d.hz),100,1e-6,'1/dt');
 assert.match(d.text,/A -5\.0000 ms · B 5\.0000 ms · Δt 10\.000 ms · 1\/Δt 100\.00 Hz/);assert.match(d.text,/CH1 · A -1?\d\.\d+ V · B \d+\.\d+ V · Δ \d+\.\d+ V/);
 ok('slider cursors read time, value and difference');

 // Tap at three quarters of the picture: cursor B is nearer and moves to one period after A's partner edge.
 const box=await p.locator('#scope-plot').boundingBox();
 await p.mouse.click(box.x+box.width*.75,box.y+box.height/2);
 d=await data();near(Number(d.tb),.02,.04/box.width,'tapped cursor B');near(Number(d.ta),-.005,1e-9,'cursor A untouched');
 // Drag cursor A onto the trigger mark.
 await p.mouse.move(box.x+box.width*.125,box.y+20);await p.mouse.down();await p.mouse.move(box.x+box.width*.25,box.y+40,{steps:6});await p.mouse.up();
 d=await data();near(Number(d.ta),0,.04/box.width,'dragged cursor A');near(JSON.parse(d.a)[0],0,.3,'value at trigger');
 near(Number(d.hz),50,1.5,'one period between the cursors');
 assert.equal(Math.abs(Number(await p.locator('#scope-cursor-a').inputValue())-250)<=2,true);
 await p.locator('#scope-plot').screenshot({path:'test-results/scope-tools-cursors.png'});
 evidence.cursors=d;ok('tap and drag move the nearer cursor');

 await p.locator('#scope-cursor-on').uncheck();assert.equal((await data()).text,'');
 await p.locator('#scope-cursor-on').check();assert.notEqual((await data()).text,'');
 ok('cursor readout follows the switch');

 await p.locator('#scope-run').click();
 assert.equal(await p.locator('#scope-run').isDisabled(),true);assert.equal(await p.locator('#scope-start').isDisabled(),true);
 await p.waitForFunction(()=>Number((/Bild (\d+)/.exec(document.querySelector('#scope-status').textContent)||[])[1])>=3,null,{timeout:65000});
 // The picture is shown while the run continues, cursors included.
 assert.equal(await p.locator('#scope-legend p').count(),1);assert.notEqual((await data()).text,'');
 assert.equal(await p.locator('#scope-stop').isDisabled(),false);
 await p.locator('#scope-stop').click();
 const end=await status();assert.match(end,/^Dauerlauf angehalten · \d+ Bilder$/);
 assert.ok(Number(/\d+/.exec(end)[0])>=3);
 assert.equal(await p.locator('#scope-run').isDisabled(),false);assert.equal(await p.locator('#scope-csv').isDisabled(),false);
 assert.match(await p.locator('#scope-meta').textContent(),/davon 10\.000 ms vor dem Trigger/);
 d=await data();near(JSON.parse(d.a)[0],0,.3,'cursor on the last picture');
 const frozen=await status();await p.waitForTimeout(1500);assert.equal(await status(),frozen);
 evidence.run=end;ok('continuous run repeats until stopped and keeps the last picture');

 // Changing the circuit ends a continuous run but keeps the picture.
 await p.locator('#scope-run').click();
 await p.waitForFunction(()=>/Bild [2-9]/.test(document.querySelector('#scope-status').textContent),null,{timeout:65000});
 await p.locator('#example').selectOption('dc-divider');
 await p.waitForFunction(()=>!/^Dauerlauf · /.test(document.querySelector('#scope-status').textContent),null,{timeout:20000});
 assert.equal(await p.locator('#scope-run').isDisabled()&&await p.locator('#scope-stop').isDisabled()===false,false);
 evidence.replaced=await status();ok('loading another circuit ends the run');

 // Phone: the new controls are reachable and large enough.
 await p.setViewportSize({width:375,height:812});
 await p.locator('#tabs button[data-tab="messen"]').click();
 await p.locator('#scope-section').evaluate(e=>e.open=true);
 const sizes=await p.evaluate(()=>['scope-run','scope-stop','scope-pre','scope-cursor-switch','scope-cursor-a','scope-cursor-b'].map(id=>{const r=document.getElementById(id).getBoundingClientRect();return {id,w:Math.round(r.width),h:Math.round(r.height)};}));
 evidence.sizes=sizes;for(const s of sizes)assert.ok(s.h>=44&&s.w>=44,s.id+' '+s.w+'×'+s.h);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),true);
 ok('phone: new controls meet the 44 px target');
 assert.deepEqual(errors,[]);pass=true;
}catch(e){
 console.error(e);process.exitCode=1;
 try{const p=b.contexts()[0]?.pages()[0];if(p){evidence.failure=await p.evaluate(()=>{const t=id=>document.getElementById(id)?.textContent;return {scope:t('scope-status'),meta:t('scope-meta'),cursor:t('scope-cursor'),error:t('error'),status:t('status')};});await p.screenshot({path:'test-results/scope-tools-failure.png'});}}catch{}
}
finally{await mkdir('test-results',{recursive:true});await writeFile('test-results/scope-tools-browser.json',JSON.stringify({pass,done,evidence,errors},null,2));await b.close();}
