// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {powerModels} from '../web/power-mosfet.mjs';
import {makePowerDynamicsDemo} from '../web/power-mosfet-dynamics.mjs';

const root='test-results/power-mosfet-coupled/ui',base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
await mkdir(root,{recursive:true});
const rows=[],blocked=[],models=powerModels(),near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
let browser,fatal=null;
try{
 const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({serviceWorkers:'block',acceptDownloads:true,viewport:{width:1440,height:1000}});
 await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
 for(const {part} of models)for(const mode of ['coupled-source','coupled-zero-tt']){
  const b=makePowerDynamicsDemo(part,mode),name=part+'-'+mode,rec={part,mode,pass:false},page=await context.newPage(),errors=[],dialogs=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>{dialogs.push({type:d.type(),message:d.message()});if(d.type()==='confirm'&&d.message().includes('dynamischen Leistungs-MOSFET-Prüfaufbau'))d.accept().catch(()=>{});else{errors.push(d.message());d.dismiss().catch(()=>{});}});
  try{
   await page.goto(base+'/');
   await page.waitForFunction(()=>!document.querySelector('#run')?.disabled&&typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csNonlinearCapacitors==='function',{},{timeout:30000});
   for(const id of ['transistor-section','commercial-models-section','power-mosfet-section']){
    const el=page.locator('#'+id);if(!await el.evaluate(e=>e.open))await el.locator(':scope > summary').click();
   }
   await page.locator('#power-model').selectOption(part);
   await page.locator('#power-dynamics-mode').selectOption(mode);
   const downloadPromise=page.waitForEvent('download',{timeout:15000});
   await page.locator('#power-dynamics-report').click();
   const download=await downloadPromise,raw=await readFile(await download.path(),'utf8'),report=JSON.parse(raw);
   await writeFile(root+'/'+name+'-export.json',raw);
   await page.locator('#power-dynamics-load').click();
   await page.waitForFunction(()=>document.querySelector('#power-info')?.textContent.includes('Gekoppelte Diode und MOSFET')&&!document.querySelector('#power-dynamics-load')?.disabled,null,{timeout:30000});
   const startState=await page.locator('#frame').evaluate(f=>{
    const w=f.contentWindow,s=w.CircuitJS1,es=s.getElements(),xml=s.exportCircuit(),doc=new w.DOMParser().parseFromString(xml,'application/xml');
    const counts=Object.fromEntries(['ResistorElm','MosfetElm','DiodeElm','CapacitorElm','ExtVoltageElm','RailElm'].map(k=>[k,es.filter(e=>e.getType()===k).length]));
    const pulse=[...doc.querySelectorAll('R[wf="5"]')].map(e=>({rise:Number(e.getAttribute('riseTime')),frequency:Number(e.getAttribute('fr'))}));
    return {xml,counts,pulse,running:s.isRunning(),dt:Number(doc.documentElement.getAttribute('ts')),tables:[...doc.querySelectorAll('c[csCv]')].map(e=>e.getAttribute('csCv'))};
   });
   await page.locator('#frame').evaluate(f=>{
    const w=f.contentWindow,s=w.CircuitJS1,start=s.getTime(),state={rows:[],done:false,error:null};w.__coupledUI=state;
    let last=0;
    s.ontimestep=()=>{try{
     if(state.done)return;const t=s.getTime()-start;if(t<=last)return;last=t;
     const v=n=>s.getNodeVoltage('SW_'+n),q=s.csNonlinearCapacitors();
     if(q.length!==3)throw Error('Missing native charge state');
     const row={t,supply:v('SUP'),gate:v('DRIVE'),d:v('D'),gi:v('GI'),q:q.map(x=>x.charge)};
     if(!Object.values(row).flat().every(Number.isFinite)||state.rows.length>=20000)throw Error('Invalid periodic demo sample');
     state.rows.push(row);if(t>=7.7e-6)state.done=true;
    }catch(e){state.error=String(e.message??e);state.done=true;}};
   });
   await page.locator('#run').click();
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__coupledUI?.done,null,{timeout:90000});
   await page.locator('#pause').click();
   const data=await page.locator('#frame').evaluate(f=>{const w=f.contentWindow,s=w.CircuitJS1;s.ontimestep=null;return {...w.__coupledUI,running:s.isRunning()};});
   await writeFile(root+'/'+name+'-raw.json',JSON.stringify(data));
   const a=data.rows;
   if(data.error||a.length<10)throw Error(data.error||'Incomplete periodic trace');
   const probe=(t)=>a.reduce((best,r)=>Math.abs(r.t-t)<Math.abs(best.t-t)?r:best,a[0]);
   // Sample only plateau regions, avoiding edge rounding.
   const expected=[[.7e-6,-1.5,0],[1.5e-6,5,0],[3.5e-6,5,10],[5.5e-6,5,0],[6.8e-6,5,0],[7.5e-6,-1.5,0]];
   const samples=expected.map(([t,supply,gate])=>({targetT:t,expectedSupply:supply,expectedGate:gate,...probe(t)}));
   const maxStep=Math.max(...a.slice(1).map((r,i)=>r.t-a[i].t)),minStep=Math.min(...a.slice(1).map((r,i)=>r.t-a[i].t));
   const tables=Object.values(b.laws).map(l=>l.points.map(p=>p.join(',')).join(';'));
   rec.checks={
    download:download.suggestedFilename()===part+'-dynamics-model.json'&&report.part===part&&report.tt===b.tt&&report.periodic===true&&report.circuit===b.circuit&&JSON.stringify(report.points)===JSON.stringify(Object.fromEntries(Object.entries(b.laws).map(([k,l])=>[k,l.points]))),
    confirmed:dialogs.length===1&&dialogs[0].type==='confirm',
    topology:startState.counts.ResistorElm===7&&startState.counts.MosfetElm===1&&startState.counts.DiodeElm===1&&startState.counts.CapacitorElm===3&&startState.counts.ExtVoltageElm===0&&startState.pulse.length===2,
    rails:startState.pulse.every(p=>near(p.rise,b.edge,1e-15)&&near(p.frequency,1/b.end,1e-6)),
    model:startState.xml.includes(b.modelName)&&startState.xml.includes(b.diodeName)&&JSON.stringify(startState.tables)===JSON.stringify(tables),
    timing:near(startState.dt,b.dt,1e-15)&&minStep>0&&maxStep<=b.dt*1.001&&a.at(-1).t>=7.7e-6,
    plateaus:samples.every(r=>near(r.t,r.targetT,b.dt*1.001)&&near(r.supply,r.expectedSupply,.001)&&near(r.gate,r.expectedGate,.001)),
    switching:samples[0].d<-.3&&samples[1].d>4.9&&samples[2].d<.5&&samples[3].d>4.9&&samples[5].d<-.3,
    stopped:!startState.running&&!data.running,
    noErrors:errors.length===0
   };
   rec.evidence={samples,acceptedSteps:a.length,maxStep,minStep,counts:startState.counts,pulse:startState.pulse};
   rec.pass=Object.values(rec.checks).every(Boolean);
  }catch(e){rec.error=String(e.message??e);}
  finally{rec.errors=errors;rec.dialogs=dialogs;rows.push(rec);console.log(JSON.stringify(rec));await page.close();}
 }
}catch(e){fatal=String(e.message??e);console.error(e);}
finally{
 if(browser)await browser.close();
 const expected=10,passed=rows.filter(r=>r.pass).length,pass=!fatal&&rows.length===expected&&passed===expected&&blocked.length===0;
 await writeFile(root+'/report.json',JSON.stringify({pass,expected,observed:rows.length,passed,blocked,fatal,rows},null,2));
 console.log(JSON.stringify({coupledUIPass:pass,expected,observed:rows.length,passed,blocked,fatal}));
 if(!pass)process.exitCode=1;
}
