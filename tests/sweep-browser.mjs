// SPDX-License-Identifier: GPL-2.0-or-later
// Parameter sweep and Bode plot against the real engine, compared with closed-form results.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
const require=createRequire(new URL('../.engine/ts/package.json',import.meta.url));
const {chromium}=require('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080';
const b=await chromium.launch({headless:true}),errors=[],done=[],evidence={};let pass=false;
const ok=name=>{done.push(name);console.log('PASS',name);};
const near=(a,e,tol,what)=>assert.ok(Math.abs(a-e)<=tol,what+': '+a+' statt '+e);
// 1 V sine into 1 kOhm and 1 µF: corner frequency 1/(2 pi R C) = 159.155 Hz.
const lowpass=`<cir f="1" ts="0.000005" ic="10.20027730826997" cb="50" pb="50" vr="5" mts="5e-11">
  <v x="96 240 96 80" f="0" wf="1" fr="50" maxv="1"/>
  <r x="96 80 240 80" f="0" r="1000"/>
  <c x="240 80 240 240" f="0" c="0.000001" iv="0" sr="0"/>
  <w x="240 240 96 240" f="0"/>
  <g x="96 240 96 272" f="0"/>
</cir>
`;
// 10 V across 1 kOhm in series with the swept resistor.
const divider=`<cir f="1" ts="0.000005" ic="10.20027730826997" cb="50" pb="50" vr="5" mts="5e-11">
  <v x="96 240 96 80" f="0" wf="0" maxv="10"/>
  <r x="96 80 240 80" f="0" r="1000"/>
  <r x="240 80 240 240" f="0" r="1000"/>
  <w x="240 240 96 240" f="0"/>
  <g x="96 240 96 272" f="0"/>
</cir>
`;
try{
 const p=await (await b.newContext({viewport:{width:1280,height:900},acceptDownloads:true})).newPage();
 p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
 const status=()=>p.locator('#sweep-status').textContent();
 const circuit=()=>p.evaluate(()=>document.querySelector('#frame').contentWindow.CircuitJS1.exportCircuit());
 const types=()=>p.evaluate(()=>document.querySelector('#frame').contentWindow.CircuitJS1.getElements().map(e=>e.getType()).join());
 const points=async()=>JSON.parse(await p.locator('#sweep-result').getAttribute('data-points'));
 const load=async text=>{await p.locator('#file').setInputFiles({name:'test.xml',mimeType:'text/xml',buffer:Buffer.from(text)});await p.waitForFunction(()=>!document.querySelector('#run').disabled);};
 const option=async(id,text)=>p.locator(id).selectOption(await p.locator(id+' option').filter({hasText:text}).first().getAttribute('value'));
 const finished=()=>p.waitForFunction(()=>/^Fertig/.test(document.querySelector('#sweep-status').textContent),null,{timeout:170000});
 const csv=async()=>{const [f]=await Promise.all([p.waitForEvent('download'),p.locator('#sweep-csv').click()]);return (await readFile(await f.path(),'utf8')).trim().split(/\r?\n/);};
 await p.goto(base+'/');
 await p.waitForFunction(()=>!document.querySelector('#run').disabled&&document.querySelector('#frame').contentWindow.CircuitJS1.getElements().length>0);

 await load(lowpass);await p.locator('#sweep-section').evaluate(e=>e.open=true);
 await p.waitForFunction(()=>document.querySelector('#sweep-target').options.length===4);
 const before=await circuit();
 await p.locator('#sweep-kind').selectOption('bode');
 assert.equal(await p.locator('#sweep-target option').count(),1);assert.match(await p.locator('#sweep-target option').textContent(),/Frequenz 50 Hz/);
 assert.equal(await p.locator('#sweep-settle').isVisible(),false);assert.equal(await p.locator('#sweep-scale').isDisabled(),true);
 await option('#sweep-probe','Kondensator');
 await p.locator('#sweep-from').fill('10');await p.locator('#sweep-to').fill('10000');await p.locator('#sweep-points').fill('13');
 const t0=Date.now();await p.locator('#sweep-start').click();
 assert.equal(await p.locator('#scope-start').isDisabled(),true);assert.equal(await p.locator('#capture-start').isDisabled(),true);
 await finished();evidence.bodeSeconds=(Date.now()-t0)/1000;
 const bode=await points(),fc=1/(2*Math.PI*1000*1e-6);
 assert.equal(bode.length,13);assert.equal(bode[0].hz,10);assert.equal(bode[12].hz,10000);
 let worstGain=0,worstPhase=0;
 for(const q of bode){
  const gain=1/Math.hypot(1,q.hz/fc),phase=-Math.atan(q.hz/fc)*180/Math.PI;
  worstGain=Math.max(worstGain,Math.abs(q.gain/gain-1));worstPhase=Math.max(worstPhase,Math.abs(q.phaseDeg-phase));
  assert.equal(q.settled,true,'settled at '+q.hz+' Hz');
 }
 evidence.bode={worstGain,worstPhase,first:bode[0],last:bode[12],periods:bode.map(q=>q.periods)};
 assert.ok(worstGain<.002,'gain error '+worstGain);assert.ok(worstPhase<.3,'phase error '+worstPhase);
 const corner=JSON.parse(await p.locator('#sweep-result').getAttribute('data-corner'));
 near(corner.upper,fc,fc*.05,'-3 dB frequency');assert.equal(corner.lower,null);evidence.corner=corner.upper;
 assert.match(await p.locator('#sweep-result').textContent(),/−3 dB oben bei ≈ 1\d\d(\.\d+)? Hz/);
 const rows=await csv();assert.equal(rows[0],'frequency_hz,gain,gain_db,phase_deg,settled');assert.equal(rows.length,14);
 near(Number(rows[13].split(',')[2]),20*Math.log10(1/Math.hypot(1,10000/fc)),.1,'CSV gain at 10 kHz');
 ok('Bode plot of an RC low pass matches theory');

 // Frequency, time step and speed of the user's circuit are back; the simulation is stopped.
 assert.equal(await circuit(),before);
 assert.equal(await p.evaluate(()=>document.querySelector('#frame').contentWindow.CircuitJS1.isRunning()),false);
 assert.equal(await p.locator('#scope-start').isDisabled(),false);
 await p.locator('#sweep-plot').screenshot({path:'test-results/sweep-bode.png'});
 ok('original circuit is restored after the run');

 await load(divider);
 await p.locator('#sweep-kind').selectOption('param');
 await p.waitForFunction(()=>document.querySelector('#sweep-target').options.length===3);
 assert.equal(await p.locator('#sweep-settle').isVisible(),true);
 // Second resistor (element 3) from 1 k to 9 k.
 await p.locator('#sweep-target').selectOption({index:2});assert.match(await p.locator('#sweep-target').evaluate(e=>e.selectedOptions[0].textContent),/^3 · Widerstand · Widerstand 1 kΩ/);
 assert.equal(await p.locator('#sweep-from-label').textContent(),'Von / Ω');
 assert.equal(await p.locator('#sweep-from').inputValue(),'100');assert.equal(await p.locator('#sweep-to').inputValue(),'10000');assert.equal(await p.locator('#sweep-scale').inputValue(),'log');
 await p.locator('#sweep-from').fill('1000');await p.locator('#sweep-to').fill('9000');await p.locator('#sweep-points').fill('5');await p.locator('#sweep-scale').selectOption('lin');
 await p.locator('#sweep-probe').selectOption({index:2});await p.locator('#sweep-settle').fill('1');await p.locator('#sweep-window').fill('2');
 await p.locator('#sweep-start').click();await finished();
 const sweep=await points();assert.deepEqual(sweep.map(q=>q.x),[1000,3000,5000,7000,9000]);
 for(const q of sweep){const v=10*q.x/(1000+q.x);near(Math.abs(q.mean),v,1e-6,'divider at '+q.x);near(q.rms,v,1e-6,'rms at '+q.x);near(q.pp,0,1e-6,'ripple');}
 const srows=await csv();assert.equal(srows[0],'value_r,mean_V,rms_V,min_V,max_V,peak_to_peak_V');assert.equal(srows.length,6);
 // Current through the same resistor: 10 V / (1 k + R).
 await p.locator('#sweep-quantity').selectOption('current');await p.locator('#sweep-start').click();await finished();
 for(const q of await points())near(Math.abs(q.mean),10/(1000+q.x),1e-9,'current at '+q.x);
 assert.match(await p.locator('#sweep-result').textContent(),/Mittelwert 1 mA bis 5 mA/);
 assert.match(await circuit(),/<r x="240 80 240 240" f="0" r="1000"\/>/);
 evidence.sweep=sweep.map(q=>q.mean);ok('resistor sweep of a divider matches Ohm\'s law for voltage and current');

 // Stop in the middle: finished points stay, the circuit is restored.
 await load(lowpass);await p.locator('#sweep-kind').selectOption('bode');
 await p.waitForFunction(()=>document.querySelector('#sweep-target').options.length===1);
 await option('#sweep-probe','Kondensator');await p.locator('#sweep-points').fill('201');
 await p.locator('#sweep-start').click();
 await p.waitForFunction(()=>/^Punkt ([4-9]|\d\d)/.test(document.querySelector('#sweep-status').textContent),null,{timeout:60000});
 await p.locator('#sweep-stop').click();
 await p.waitForFunction(()=>/^Abgebrochen/.test(document.querySelector('#sweep-status').textContent),null,{timeout:20000});
 assert.match(await status(),/^Abgebrochen · \d+ Punkte bleiben stehen$/);
 const partial=(await points()).length;assert.ok(partial>=3&&partial<201);
 assert.equal(await circuit(),before);assert.equal(await p.locator('#sweep-csv').isDisabled(),false);assert.equal(await p.locator('#sweep-start').isDisabled(),false);
 assert.equal(await p.locator('#error').textContent(),'');
 evidence.partial=partial;ok('stopping keeps the finished points and restores the circuit');

 // Loading something else ends the sweep and leaves the new circuit alone.
 await p.locator('#sweep-start').click();
 await p.waitForFunction(()=>/^Punkt ([3-9]|\d\d)/.test(document.querySelector('#sweep-status').textContent),null,{timeout:60000});
 await load(divider);
 await p.waitForFunction(()=>/^Andere Schaltung geladen/.test(document.querySelector('#sweep-status').textContent),null,{timeout:20000});
 await p.waitForTimeout(1500);
 assert.equal(await types(),'VoltageElm,ResistorElm,ResistorElm,WireElm,GroundElm');assert.match(await circuit(),/maxv="10"/);
 assert.equal(await p.locator('#sweep-stop').isDisabled(),true);
 assert.match(await status(),/^Andere Schaltung geladen; Sweep beendet · \d+ Punkte bleiben stehen$/);
 ok('loading another circuit ends the sweep without overwriting it');

 // Bad range is reported, nothing runs.
 await p.locator('#sweep-kind').selectOption('param');await p.locator('#sweep-from').fill('5');await p.locator('#sweep-to').fill('5');
 // Told when leaving the field, forgiven when it is touched again, and once more on start.
 await p.locator('#sweep-to').blur();
 assert.match(await p.locator('#sweep-hint').textContent(),/Von und Bis müssen verschiedene Zahlen sein/);
 assert.equal(await p.locator('#sweep-to').getAttribute('aria-invalid'),'true');
 await p.locator('#sweep-to').focus();
 assert.equal(await p.locator('#sweep-hint').textContent(),'');assert.equal(await p.locator('#sweep-to').getAttribute('aria-invalid'),null);
 await p.locator('#sweep-start').click();
 await p.waitForFunction(()=>/Bereich nicht nutzbar/.test(document.querySelector('#sweep-status').textContent));
 assert.equal(await p.locator('#sweep-start').isDisabled(),false);
 // The start button stays clickable and says why nothing runs.
 await p.locator('#sweep-to').fill('50');await p.locator('#scope-section').evaluate(e=>e.open=true);
 await p.waitForFunction(()=>!document.querySelector('#scope-run').disabled);
 await p.locator('#scope-run').click();assert.equal(await p.locator('#sweep-start').isDisabled(),false);
 await p.locator('#sweep-start').click();
 assert.equal(await status(),'Erst die laufende Messung oder Oszilloskopaufnahme beenden.');
 await p.locator('#scope-stop').click();
 for(const [id,text] of [['sweep-start','Sweep starten'],['sweep-stop','Sweep abbrechen'],['sweep-csv','CSV exportieren'],['scope-run','Dauerlauf starten'],['scope-stop','Aufnahme stoppen']])assert.equal(await p.locator('#'+id).textContent(),text);
 assert.equal(await p.locator('label[for="sweep-quantity"]').isVisible(),true);
 ok('invalid range and blocked start are explained');

 await p.setViewportSize({width:375,height:812});
 await p.locator('#tabs button[data-tab="messen"]').click();
 await p.locator('#sweep-section').evaluate(e=>e.open=true);
 const sizes=await p.evaluate(()=>['sweep-kind','sweep-target','sweep-from','sweep-to','sweep-points','sweep-scale','sweep-probe','sweep-quantity','sweep-settle','sweep-window','sweep-stat','sweep-start','sweep-stop','sweep-csv'].map(id=>{const r=document.getElementById(id).getBoundingClientRect();return {id,w:Math.round(r.width),h:Math.round(r.height),top:Math.round(r.top)};}));
 evidence.sizes=sizes;for(const s of sizes)assert.ok(s.h>=44&&s.w>=44,s.id+' '+s.w+'×'+s.h);
 // Range fields share one line.
 assert.equal(sizes[2].top,sizes[3].top);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),true);
 assert.equal(await p.evaluate(()=>{const s=document.getElementById('panel');return s.scrollWidth<=s.clientWidth;}),true);
 ok('phone: controls meet the 44 px target, no sideways scrolling');
 assert.deepEqual(errors,[]);pass=true;
}catch(e){
 console.error(e);process.exitCode=1;
 try{const p=b.contexts()[0]?.pages()[0];if(p){evidence.failure=await p.evaluate(()=>{const t=id=>document.getElementById(id)?.textContent;return {sweep:t('sweep-status'),result:t('sweep-result'),error:t('error'),status:t('status')};});await p.screenshot({path:'test-results/sweep-failure.png'});}}catch{}
}
finally{await mkdir('test-results',{recursive:true});await writeFile('test-results/sweep-browser.json',JSON.stringify({pass,done,evidence,errors},null,2));await b.close();}
