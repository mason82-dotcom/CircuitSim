// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {powerModels,powerCases,makePowerBench,powerReferenceDeck} from '../web/power-mosfet.mjs';
const root='test-results/power-mosfet-dc',base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
await mkdir(root,{recursive:true});
const rows=[],models=powerModels();
let browser,fatal=null;
const near=(a,b,abs,rel)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=Math.max(abs,rel*Math.max(Math.abs(a),Math.abs(b)));
async function reference(name,deck,nodes){
 const path=root+'/'+name+'.cir';await writeFile(path,deck);
 const r=spawnSync('ngspice',['-b',path],{encoding:'utf8',timeout:20000,maxBuffer:1024*1024});
 const log=(r.stdout??'')+'\n'+(r.stderr??'');await writeFile(root+'/'+name+'.log',log);
 if(r.status!==0||r.error||/^\s*(fatal error|error:)/im.test(log))throw Error('ngspice failure');
 return Object.fromEntries(nodes.map(n=>{const m=log.match(new RegExp('^\\s*v\\('+n+'\\)\\s*=\\s*([+-]?[\\d.]+(?:e[+-]?\\d+)?)','im'));if(!m||!Number.isFinite(Number(m[1])))throw Error('Missing reference node '+n);return [n,Number(m[1])];}));
}
try{
 const control=await reference('positive-control','Reference divider\nVsup sup 0 5\nR1 sup d 1000\nR2 d 0 1000\n.control\nop\nprint v(d)\nquit\n.endc\n.end\n',['d']);
 if(!near(control.d,2.5,1e-8,0))throw Error('Reference positive control failed');
 const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
 browser=await chromium.launch({headless:true});const context=await browser.newContext({serviceWorkers:'block'});
 await context.route('**/*',r=>new URL(r.request().url()).origin===origin||/^(data:|blob:|about:)/.test(r.request().url())?r.continue():r.abort());
 for(const model of models)for(const c of powerCases(model)){
  const b=makePowerBench(model.part,c.id),name=b.part+'-'+b.state,rec={part:b.part,state:b.state,pass:false},errors=[];
  let page;
  try{
   const ref=await reference(name,powerReferenceDeck(b),['d','g','di','si','gi']);
   rec.reference={...ref,loadA:(b.supply-ref.d)/b.load,gateA:(b.gate-ref.g)/b.driveOhm};
   page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
   await page.goto(base+'/');await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.getElements==='function'&&!document.querySelector('#run')?.disabled,null,{timeout:30000});
   await page.locator('#frame').evaluate(async(frame,b)=>{
    const w=frame.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);await s.importCircuit(b.circuit,false);
    const es=s.getElements(),rs=es.filter(e=>e.getType()==='ResistorElm'),ds=es.filter(e=>e.getType()==='DiodeElm'),ms=es.filter(e=>e.getType()==='MosfetElm');
    if(rs.length!==6||ds.length!==1||ms.length!==1)throw Error('Topology mismatch');
    const start=s.getTime(),st={samples:[],done:false,error:null,models:s.exportCircuit().includes(b.modelName)&&s.exportCircuit().includes(b.diodeName)};
    w.__powerDC=st;let last=-Infinity;
    s.ontimestep=()=>{try{if(st.done)return;const t=s.getTime()-start;if(t<.005||t<=last)return;last=t;const v=n=>s.getNodeVoltage('PWR_'+n);
     const row=[t,v('SUP'),v('DRIVE'),v('D'),v('G'),v('DI'),v('SI'),v('GI'),v('S'),...rs.map(r=>r.getCurrent()),ds[0].getCurrent()];
     if(!row.every(Number.isFinite)||st.samples.length>=10000)throw Error('Invalid sample');
     st.samples.push(row);if(t>=.006)st.done=true;
    }catch(e){st.error=String(e.message??e);st.done=true;}};
    s.setSimRunning(true);
   },b);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__powerDC?.done,null,{timeout:45000});
   const data=await page.locator('#frame').evaluate(f=>{const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;return w.__powerDC;});
   await writeFile(root+'/'+name+'-raw.json',JSON.stringify({columns:['time','sup','drive','d','g','di','si','gi','s','loadI','driveI','rdI','rsI','rgI','rdsI','bodyI'],...data}));
   const a=data.samples;if(data.error||a.length<5)throw Error(data.error||'Incomplete samples');
   const avg=i=>a.reduce((n,r)=>n+r[i],0)/a.length,span=i=>Math.max(...a.map(r=>r[i]))-Math.min(...a.map(r=>r[i]));
   const r=b.model.resistors,ohm=Math.max(...a.map(z=>Math.max(Math.abs(z[9]-(z[1]-z[3])/b.load),Math.abs(z[10]-(z[2]-z[4])/b.driveOhm),Math.abs(z[11]-(z[3]-z[5])/r.RD),Math.abs(z[12]-(z[6]-z[8])/r.RS),Math.abs(z[13]-(z[4]-z[7])/r.RG),Math.abs(z[14]-(z[3]-z[8])/r.RDS))));
   const kcl=Math.max(...a.map(z=>Math.abs(z[9]-z[11]-z[14]+z[15])));
   rec.engine={d:avg(3),g:avg(4),di:avg(5),si:avg(6),gi:avg(7),loadA:avg(9),gateA:avg(10),bodyA:avg(15),samples:a.length};
   rec.evidence={ohm,kcl,currentSpan:span(9),voltageSpan:span(3),maxStep:Math.max(...a.slice(1).map((z,i)=>z[0]-a[i][0]))};
   rec.checks={models:data.models,noErrors:!errors.length,source:a.every(z=>near(z[1],b.supply,.001,0)&&near(z[2],b.gate,.001,0)&&Math.abs(z[8])<.001),timing:a.at(-1)[0]-a[0][0]>=.0009&&a.slice(1).every((z,i)=>z[0]>a[i][0]&&z[0]-a[i][0]<=b.timeStep*1.001),ohm:ohm<=1e-6,kcl:kcl<=1e-5,stable:span(9)<=Math.max(1e-7,Math.abs(avg(9))*.002)&&span(3)<=.001,load:near(rec.engine.loadA,rec.reference.loadA,20e-6,.05),gate:near(rec.engine.gateA,rec.reference.gateA,5e-6,.1),voltage:['d','g','di','si','gi'].every(n=>near(rec.engine[n],ref[n],.02,.05)),bodyDirection:b.state!=='body-diode'||rec.engine.bodyA>.01&&rec.engine.loadA<-.01};
   rec.pass=Object.values(rec.checks).every(Boolean);
  }catch(e){rec.error=String(e.message??e);}finally{if(page)await page.close();}
  rec.errors=errors;rows.push(rec);console.log(JSON.stringify(rec));
 }
}catch(e){fatal=String(e.message??e);console.error(e);}
finally{
 if(browser)await browser.close();
 const expected=models.length*5,passed=rows.filter(r=>r.pass).length,pass=!fatal&&rows.length===expected&&passed===expected;
 await writeFile(root+'/report.json',JSON.stringify({pass,scope:'reduced static Qucs power model only',expected,observed:rows.length,passed,failed:rows.length-passed,fatal,rows},null,2));
 console.log(JSON.stringify({pass,expected,observed:rows.length,passed,failed:rows.length-passed,fatal}));
 if(!pass)process.exitCode=1;
}
