// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
const require = createRequire(new URL('../.engine/ts/package.json', import.meta.url));
const { chromium } = require('playwright');
const base = process.env.CIRCUITSIM_URL || 'http://127.0.0.1:8080';
const origin = new URL(base).origin;
const browser = await chromium.launch({headless:true});
const context = await browser.newContext({viewport:{width:1280,height:900},acceptDownloads:true,serviceWorkers:'block'});
const page = await context.newPage();
const external = [], errors = [], results = [];
await page.route('**/*', route => {
  const u = new URL(route.request().url());
  if (u.origin === origin || ['data:','blob:','about:'].includes(u.protocol)) return route.continue();
  external.push(u.origin); return route.abort();
});
page.on('pageerror', e => errors.push(e.message));
const simReady = () => page.waitForFunction(()=>typeof document.querySelector('#frame').contentWindow.CircuitJS1?.getElements==='function',null,{timeout:30000});
const engine = () => page.frameLocator('#frame');
const child = () => page.frames().find(f=>f.parentFrame()===page.mainFrame());
const near = (actual,expected,tol,label) => {
  assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=tol,`${label}: ${actual} expected ${expected} ± ${tol}`);
};
const report = (name,actual,expected,tolerance) => {results.push({name,actual,expected,tolerance});console.log('PASS',name,actual);};
async function fresh(key) {
  await page.goto(base+'/');
  await simReady();
  await page.locator('#load').waitFor();
  await page.waitForFunction(()=>!document.querySelector('#load').disabled);
  await page.locator('#file').setInputFiles(new URL('../web/examples/'+key+'.txt',import.meta.url).pathname);
  await page.waitForFunction(()=>!document.querySelector('#load').disabled && !document.querySelector('#error').textContent);
  await child().evaluate(()=>window.CircuitJS1.setSimRunning(false));
}
async function runCapture(kind, duration) {
  return child().evaluate(({kind,duration}) => new Promise((resolve,reject)=>{
    const sim=window.CircuitJS1;
    const type=kind==='rc'?'CapacitorElm':'ResistorElm';
    const elm=sim.getElements().find(e=>e.getType()===type);
    if(!elm) return reject(new Error('missing '+type));
    const begin=sim.getTime(), limit=begin+duration, samples=[];
    let done=false;
    const timer=setTimeout(()=>{done=true;sim.ontimestep=null;sim.setSimRunning(false);reject(new Error('simulation timeout'));},40000);
    sim.ontimestep=()=>{
      if(done)return;
      const t=sim.getTime()-begin, v=elm.getVoltageDiff();
      if(Number.isFinite(v))samples.push([t,v]);
      if(sim.getTime()>=limit){done=true;clearTimeout(timer);sim.ontimestep=null;setTimeout(()=>{sim.setSimRunning(false);resolve(samples);},0);}
    };
    sim.setSimRunning(true);
  }),{kind,duration});
}
try {
  await fresh('dc-divider');
  await page.locator('#run').click();
  await page.waitForFunction(()=>{
    const s=document.querySelector('#frame').contentWindow.CircuitJS1;
    return s.isRunning()&&s.getElements().filter(e=>e.getType()==='ResistorElm').every(e=>Math.abs(e.getCurrent())>.001);
  },null,{timeout:30000});
  await page.locator('#pause').click();
  await page.waitForFunction(()=>!document.querySelector('#frame').contentWindow.CircuitJS1.isRunning());
  const dc=await child().evaluate(()=>window.CircuitJS1.getElements().filter(e=>e.getType()==='ResistorElm').map(e=>({v:Math.abs(e.getVoltageDiff()),i:Math.abs(e.getCurrent())})));
  assert.equal(dc.length,2);
  dc.forEach((r,i)=>{near(r.v,5,.005,'DC voltage');near(r.i,.005,.000005,'DC current');report('DC R'+(i+1),r,{v:5,i:.005},{v:.005,i:.000005});});
  await page.waitForFunction(()=>document.querySelector('#values').textContent.includes('ResistorElm'));
  for(const [id,filename] of [['save','schaltung.txt'],['csv','messwerte.csv']]){
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#'+id).click()]);
    assert.equal(download.suggestedFilename(),filename);
    const data=await readFile(await download.path(),'utf8');
    assert.ok(data.length>30);
    if(id==='csv')assert.ok(data.includes('ResistorElm')&&data.includes('voltage_V'));
    else {await child().evaluate(async text=>{await window.CircuitJS1.importCircuit(text,false)},data);assert.equal(await child().evaluate(()=>window.CircuitJS1.getElements().filter(e=>e.getType()==='ResistorElm').length),2);}
    report('UI '+id,true,true,0);
  }
  await fresh('rc-charge');
  const rc=await runCapture('rc',.1);
  assert.ok(rc.length>100,'RC sample count');
  const last=rc.at(-1), uc=Math.abs(last[1]), expected=5*(1-Math.exp(-last[0]/.1));
  near(uc,expected,.04,'RC voltage');report('RC charge',uc,expected,.04);
  await fresh('ac-rms');
  const ac=await runCapture('ac',.04);
  let integral=0, duration=0;
  for(let i=1;i<ac.length;i++){const [t,v]=ac[i], [prev,pv]=ac[i-1];const dt=t-prev;if(dt>0){integral+=dt*(v*v+pv*pv)/2;duration+=dt;}}
  assert.ok(duration>=.039&&ac.length>100);
  const rms=Math.sqrt(integral/duration);near(rms,10/Math.sqrt(2),.08,'AC RMS');report('AC RMS (time weighted)',rms,10/Math.sqrt(2),.08);
  await page.setViewportSize({width:412,height:915});
  await page.waitForFunction(()=>document.documentElement.scrollWidth<=window.innerWidth);
  await page.locator('#focus').click();
  assert.equal(await page.locator('#panel').isVisible(),false);
  await page.locator('#focus').click();
  assert.equal(await page.locator('#panel').isVisible(),true);
  page.once('dialog',d=>d.accept());
  await page.locator('#example').selectOption('dc-divider');
  await page.waitForFunction(()=>!document.querySelector('#example').disabled);
  assert.equal(await child().evaluate(()=>window.CircuitJS1.getElements().filter(e=>e.getType()==='ResistorElm').length),2);
  report('Mobile layout and example import',true,true,0);
  await fresh('ac-rms');
  await page.waitForFunction(()=>!document.querySelector('#capture-start').disabled);
  await page.locator('#probe').selectOption({label:await page.locator('#probe option').filter({hasText:'ResistorElm'}).first().textContent()});
  await page.locator('#capture-ms').fill('100');
  await page.locator('#capture-start').click();
  await page.waitForFunction(()=>document.querySelector('#capture-status').textContent==='Messung abgeschlossen',null,{timeout:65000});
  near(Number(await page.locator('#m-rmsV').textContent()),10/Math.sqrt(2),.08,'UI RMS');
  near(Number(await page.locator('#m-frequency').textContent()),50,.2,'UI frequency');
  near(Number(await page.locator('#m-fft').textContent()),50,.2,'UI FFT peak');
  report('Frequency and FFT',true,true,0);
  const [trace]=await Promise.all([page.waitForEvent('download'),page.locator('#trace-csv').click()]);
  assert.ok((await readFile(await trace.path(),'utf8')).startsWith('time_s,voltage_V,current_A'));
  report('Virtual instrument and trace CSV',true,true,0);
  await page.locator('summary').filter({hasText:'Lokale Projekte'}).click();
  await page.locator('#project-name').fill('AC-Test');
  await page.locator('#project-save').click();
  await page.waitForFunction(()=>document.querySelector('#project-status').textContent==='Gespeichert');
  const [backup]=await Promise.all([page.waitForEvent('download'),page.locator('#backup-save').click()]);
  const backupPath=await backup.path();
  assert.equal(JSON.parse(await readFile(backupPath,'utf8')).projects[0].name,'AC-Test');
  await page.reload();await simReady();
  await page.waitForFunction(()=>!document.querySelector('#run').disabled);
  await page.locator('summary').filter({hasText:'Lokale Projekte'}).click();
  await page.locator('#project-list').selectOption('AC-Test');
  page.once('dialog',d=>d.accept());await page.locator('#project-load').click();
  await page.waitForFunction(()=>document.querySelector('#project-status').textContent==='Geladen'||!!document.querySelector('#error').textContent);
  assert.equal(await page.locator('#error').textContent(),'','project load error');
  assert.equal(await page.locator('#project-status').textContent(),'Geladen');
  assert.equal(await child().evaluate(()=>window.CircuitJS1.getElements().filter(e=>e.getType()==='ResistorElm').length),1);
  page.once('dialog',d=>d.accept());await page.locator('#project-delete').click();
  await page.waitForFunction(()=>document.querySelector('#project-list').options.length===1);
  await page.locator('#backup-file').setInputFiles(backupPath);
  await page.waitForFunction(()=>document.querySelector('#project-status').textContent==='1 Projekte importiert');
  assert.equal(await page.locator('#project-list option[value="AC-Test"]').count(),1);
  report('Local project persistence, deletion and backup restore',true,true,0);
  await fresh('dc-divider');
  await page.locator('summary').filter({hasText:'Vierkanal-Oszilloskop'}).click();
  await page.waitForFunction(()=>document.querySelector('#scope-ch1').options.length>2);
  const resistors=await page.locator('#scope-ch1 option').filter({hasText:'ResistorElm'}).evaluateAll(a=>a.map(e=>e.value));
  assert.equal(resistors.length,2);
  await page.locator('#scope-ch1').selectOption(resistors[0]);
  await page.locator('#scope-ch2').selectOption(resistors[1]);
  await page.locator('#scope-start').click();
  await page.waitForFunction(()=>document.querySelector('#scope-status').textContent==='Oszilloskopaufnahme abgeschlossen',null,{timeout:65000});
  const [scopeFile]=await Promise.all([page.waitForEvent('download'),page.locator('#scope-csv').click()]);
  const rows=(await readFile(await scopeFile.path(),'utf8')).trim().split(/\r?\n/);
  assert.equal(rows[0],'time_s,CH1_V,CH2_V');
  for(const row of [rows[1],rows.at(-1)]){const [t,v1,v2]=row.split(',').map(Number);near(Math.abs(v1),5,.005,'scope CH1');near(Math.abs(v2),5,.005,'scope CH2');}
  near(Number(rows.at(-1).split(',')[0]),.04,1e-9,'scope timebase');
  report('Synchronized two-channel DC scope',true,true,0);
  await fresh('ac-rms');
  await page.locator('summary').filter({hasText:'Vierkanal-Oszilloskop'}).click();
  await page.waitForFunction(()=>[...document.querySelector('#scope-ch1').options].some(o=>o.textContent.includes('ResistorElm')));
  await page.locator('#scope-ch1').selectOption({label:await page.locator('#scope-ch1 option').filter({hasText:'ResistorElm'}).first().textContent()});
  await page.locator('#scope-mode').selectOption('rising');await page.locator('#scope-level').fill('0');
  await page.locator('#scope-start').click();
  await page.waitForFunction(()=>document.querySelector('#scope-status').textContent==='Oszilloskopaufnahme abgeschlossen',null,{timeout:65000});
  const [trig]=await Promise.all([page.waitForEvent('download'),page.locator('#scope-csv').click()]);
  const tr=(await readFile(await trig.path(),'utf8')).trim().split(/\r?\n/);
  near(Number(tr[1].split(',')[1]),0,.001,'trigger voltage');assert.ok(Number(tr[2].split(',')[1])>0,'rising edge');
  report('Rising-edge triggered AC scope',true,true,0);
  await page.locator('summary').filter({hasText:'Beispielschaltungen'}).click();
  await page.waitForFunction(()=>document.querySelector('#catalog-status').textContent==='Offline-Katalog bereit');
  const catalog=await page.evaluate(()=>fetch('./example-catalog.json').then(r=>r.json()));
  assert.equal(catalog.upstreamFiles,373);assert.equal(catalog.upstreamListedFiles,366);
  assert.equal(catalog.items.length,376);
  assert.ok(catalog.items.every(x=>x.descriptionDE&&x.categoryDE.length));
  assert.equal(catalog.items.filter(x=>x.noteKind==='specific').length,15);
  assert.ok(catalog.items.find(x=>x.id==='voltdivide.txt').expectedDE.includes('2,5 V'));
  assert.equal(await page.locator('.gallery-card').count(),12);
  await page.locator('#gallery-more').click();
  assert.equal(await page.locator('.gallery-card').count(),24);
  await page.locator('#catalog-source').selectOption('voltsim');
  assert.equal(await page.locator('#catalog-list option').count(),5);
  assert.equal(await page.locator('.gallery-card').count(),5);
  await page.locator('#catalog-query').fill('Bandpassfilter');
  assert.equal(await page.locator('#catalog-list option').count(),1);
  assert.equal(await page.locator('.gallery-card[data-id="bandpass.txt"] svg path').count(),2);
  await page.locator('.gallery-fav').click();
  await page.locator('#catalog-source').selectOption('favorites');
  assert.equal(await page.locator('.gallery-card').count(),1);
  await page.reload();await simReady();
  await page.locator('#gallery-jump').click();
  await page.waitForFunction(()=>document.querySelector('#catalog-status').textContent==='Offline-Katalog bereit');
  await page.locator('#catalog-source').selectOption('favorites');
  assert.equal(await page.locator('.gallery-card[data-id="bandpass.txt"]').count(),1);
  assert.equal(await page.locator('.gallery-fav').getAttribute('aria-pressed'),'true');
  await page.waitForFunction(()=>!document.querySelector('.gallery-open').disabled);
  page.once('dialog',d=>d.accept());await page.locator('.gallery-open').click();
  await page.waitForFunction(()=>document.querySelector('#catalog-status').textContent.startsWith('Geladen:'));
  assert.ok(await child().evaluate(()=>window.CircuitJS1.getElements().some(e=>e.getType()==='InductorElm')));
  assert.equal(await page.locator('#voltsim-gallery').getAttribute('href'),'https://www.voltsimulator.com/gallery/');
  assert.equal(await page.locator('#voltsim-555-guide').getAttribute('href'),'https://www.voltsimulator.com/circuits/555-timer-astable/');
  assert.ok(!external.some(u=>u.includes('voltsimulator.com')),'external references must not be fetched automatically');
  report('Complete catalog and VoltSim analogue search/import',true,true,0);
  // Synthetic bytes deliberately include invalid UTF-8. Never interpret as VoltSim data.
  await page.locator('#original-section summary').click();
  await page.waitForFunction(()=>document.querySelector('#original-status').textContent==='Originalarchiv bereit');
  const raw=Buffer.from([0,255,195,40,10,13]);
  await page.locator('#original-source').fill('https://www.voltsimulator.com/gallery/');
  await page.locator('#original-file').setInputFiles({name:'fixture.bin',mimeType:'application/octet-stream',buffer:raw});
  await page.waitForFunction(()=>document.querySelector('#original-status').textContent==='Originaldatei archiviert');
  await page.reload();await simReady();await page.locator('#original-section summary').click();
  await page.waitForFunction(()=>document.querySelector('#original-count').textContent.startsWith('1 von 1'));
  const [original]=await Promise.all([page.waitForEvent('download'),page.locator('.original-export').click()]);
  assert.deepEqual(await readFile(await original.path()),raw);
  await page.locator('#original-file').setInputFiles({name:'duplicate.bin',mimeType:'application/octet-stream',buffer:raw});
  await page.waitForFunction(()=>document.querySelector('#original-status').textContent==='Archivierung fehlgeschlagen');
  assert.ok((await page.locator('#error').textContent()).includes('identischer SHA-256'));
  report('Original archive binary preservation and duplicate detection',true,true,0);
  assert.deepEqual(errors,[],'uncaught browser errors');
} catch(e) {console.error(e);await mkdir('test-results',{recursive:true});await page.screenshot({path:'test-results/browser-failure.png',fullPage:true}).catch(()=>{});process.exitCode=1;}
finally {await mkdir('test-results',{recursive:true});await writeFile('test-results/browser.json',JSON.stringify({results,externalRequestsBlocked:[...new Set(external)],pageErrors:errors,pass:!process.exitCode},null,2));await browser.close();}
