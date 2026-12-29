// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {powerModels} from '../web/power-mosfet.mjs';
import {makeMillerBench,millerReferenceDeck,millerCharge} from '../web/power-mosfet-miller.mjs';
import {checkTrace,traceAt,waveformRms,integrateTrace} from '../web/power-mosfet-dynamics-analysis.mjs';
const root='test-results/power-mosfet-miller',base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
await mkdir(root,{recursive:true});
const keys=['drive','gi','di','n4','n5','n6','n10','n11','i2','i1'],nodes=keys.slice(0,8),rows=[];
const near=(x,y,a,r=0)=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=Math.max(a,r*Math.max(Math.abs(x),Math.abs(y)));
let browser,fatal=null;
try{
 const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
 browser=await chromium.launch({headless:true});const context=await browser.newContext({serviceWorkers:'block'});
 await context.route('**/*',r=>new URL(r.request().url()).origin===origin||/^(data:|blob:|about:)/.test(r.request().url())?r.continue():r.abort());
 for(const {part} of powerModels())for(const dt of [1e-9,2e-9]){
  const b=makeMillerBench(part,dt),name=part+'-'+dt,rec={part,dt,pass:false},page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/');await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csNonlinearCapacitors==='function'&&!document.querySelector('#run')?.disabled,null,{timeout:30000});
   await page.locator('#frame').evaluate(async(f,b)=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);await s.importCircuit(b.circuit,false);
    const es=s.getElements(),cs=es.filter(e=>e.getType()==='CapacitorElm'),ds=es.filter(e=>e.getType()==='DiodeElm'),rs=es.filter(e=>e.getType()==='ResistorElm'),cc=es.filter(e=>e.getType()==='CCCSElm'),vc=es.filter(e=>e.getType()==='VCVSElm');
    if(cs.length!==2||ds.length!==3||rs.length!==3||cc.length!==2||vc.length!==1)throw Error('Native topology mismatch');
    const start=s.getTime(),st={rows:[],done:false,error:null,on:null,off:null,xml:s.exportCircuit()};w.__miller=st;
    s.setExtVoltage('MILLER_GATE',0);
    let last=0;
    s.ontimestep=()=>{try{
     if(st.done)return;const t=s.getTime()-start;if(t<=last)return;last=t;
     const v=n=>s.getNodeVoltage('ML_'+n),q=s.csNonlinearCapacitors(),cap=cs.map(e=>e.getCurrent()),diode=ds.map(e=>e.getCurrent());
     if(q.length!==2)throw Error('Missing charge state');
     // Sensor currents reconstructed from KCL at exclusive input nodes,
     // independently of the controlled-source current display convention.
     const r={t,drive:v('DRIVE'),gi:v('GI'),di:v('DI'),n4:v('4'),n5:v('5'),n6:v('6'),n10:v('10'),n11:v('11'),ground:v('0'),i2:cap[0]-diode[0],i1:-cap[1],cap,diode,res:rs.map(e=>e.getCurrent()),q:q.map(x=>x.charge),cv:q.map(x=>x.voltage),sr:q.map(x=>x.seriesResistance)};
     if(!Object.values(r).flat().every(Number.isFinite)||st.rows.length>=10000)throw Error('Invalid sample');
     st.rows.push(r);
     if(st.on===null&&t>=b.tOn)st.on=t;if(st.off===null&&t>=b.tOff)st.off=t;
     const ramp=(at,e)=>e===null?0:Math.min(1,Math.max(0,(at-e)/b.edge));
     s.setExtVoltage('MILLER_GATE',b.gate*(ramp(t+b.dt,st.on)-ramp(t+b.dt,st.off)));
     if(t>=b.end)st.done=true;
    }catch(e){st.error=String(e.message??e);st.done=true;}};
    s.setSimRunning(true);
   },{circuit:b.circuit,dt:b.dt,tOn:b.tOn,tOff:b.tOff,edge:b.edge,gate:b.gate,end:b.end});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__miller?.done,null,{timeout:90000});
   const data=await page.locator('#frame').evaluate(f=>{const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;return w.__miller;});
   await writeFile(root+'/'+name+'-native.json',JSON.stringify(data));
   if(data.error||!data.on||!data.off)throw Error(data.error||'Missing excitation');
   const file=root+'/'+name+'.dat',deck=millerReferenceDeck(b,{on:data.on,off:data.off,file});
   await writeFile(root+'/'+name+'.cir',deck);
   const p=spawnSync('ngspice',['-b',root+'/'+name+'.cir'],{encoding:'utf8',timeout:30000,maxBuffer:2*1024*1024}),log=(p.stdout??'')+'\n'+(p.stderr??'');
   await writeFile(root+'/'+name+'.log',log);
   if(p.status!==0||p.error||/timestep too small|simulation\(s\) aborted|^\s*(fatal error|error:)/im.test(log))throw Error('Reference failed');
   const lines=(await readFile(file,'utf8')).trim().split(/\r?\n/),header=lines.shift().trim().split(/\s+/);
   if(header.length!==keys.length+1||header[0].toLowerCase()!=='time')throw Error('Reference header');
   const ref=lines.map(l=>{const v=l.trim().split(/\s+/).map(Number);if(v.length!==keys.length+1)throw Error('Reference row');return Object.fromEntries(['t',...keys].map((k,i)=>[k,v[i]]));});
   const a=data.rows.filter(r=>r.t>=.5e-6&&r.t<=b.end);checkTrace(a,keys);checkTrace(ref,keys);
   const first=a[0],last=a.at(-1),maxStep=Math.max(...a.slice(1).map((r,i)=>r.t-a[i].t)),rms=waveformRms(a,ref,keys,.5e-6+b.dt,b.end-.1e-6,b.dt);
   let maxMirror=0,maxSense=0,maxKcl=0,maxOhm=0,maxPin=0,maxQ=0,maxNativeQ=0,maxQspan=0,integrated=0,maxCapQ=0,capIntegrated=0;
   const q0=millerCharge(b,first.cv[0]),cap0=b.CAP*first.cv[1];
   for(let j=0;j<a.length;j++){
    const r=a[j],I=r.res,C=r.cap,D=r.diode;
    maxMirror=Math.max(maxMirror,Math.abs(r.n10-(r.di-r.gi)));maxSense=Math.max(maxSense,Math.abs(r.n4-r.ground),Math.abs(r.n11-r.n6));
    maxKcl=Math.max(maxKcl,Math.abs(I[0]+r.i1+r.i2),Math.abs(D[0]+D[1]-C[0]-I[1]),Math.abs(D[2]-I[2]+r.i1));
    maxOhm=Math.max(maxOhm,Math.abs(I[0]-(r.drive-r.gi)/b.driveOhm),Math.abs(I[1]-(r.n5-r.n10)/b.RL),Math.abs(I[2]-(r.n6-r.n10)/b.RCAP));
    maxPin=Math.max(maxPin,Math.abs(r.cv[0]-(r.n5-r.n4-C[0]*r.sr[0])),Math.abs(r.cv[1]-(r.n11-r.n10-C[1]*r.sr[1])));
    const q=millerCharge(b,r.cv[0]),qcap=b.CAP*r.cv[1];maxQspan=Math.max(maxQspan,Math.abs(q-q0));
    maxNativeQ=Math.max(maxNativeQ,Math.abs(r.q[0]-b.law.charge(r.cv[0])),Math.abs(r.q[1]-qcap));
    if(j){const step=r.t-a[j-1].t;integrated+=C[0]*step;capIntegrated+=C[1]*step;maxQ=Math.max(maxQ,Math.abs(integrated-(q-q0)));maxCapQ=Math.max(maxCapQ,Math.abs(capIntegrated-(qcap-cap0)));}
   }
   const qGate=r=>integrateTrace(r,data.on,data.on+b.edge+0.5e-6,['drive','gi'],z=>(z.drive-z.gi)/b.driveOhm);
   const qn=qGate(a),qr=qGate(ref),peak=Math.max(...a.map(r=>Math.abs((r.drive-r.gi)/b.driveOhm)));
   const ramp=(t,e)=>Math.min(1,Math.max(0,(t-e)/b.edge));
   rec.checks={noErrors:errors.length===0,models:b.modelNames.every(n=>data.xml.includes(n)),coverage:first.t<=.5e-6+b.dt*1.001&&last.t>=b.end-b.dt*1.001&&ref.at(-1).t>=b.end-1e-15,maxStep:maxStep<=b.dt*1.001,
    source:a.every(r=>near(r.di,b.drain,.001)&&near(r.ground,0,1e-7)&&near(r.drive,b.gate*(ramp(r.t,data.on)-ramp(r.t,data.off)),.001)),
    mirror:maxMirror<=1e-6,sense:maxSense<=1e-7,kcl:maxKcl<=1e-5,ohm:maxOhm<=1e-6,pins:maxPin<=1e-7,
    charge:maxQ<=Math.max(1e-15,maxQspan*.005),capCharge:maxCapQ<=1e-15,nativeCharge:maxNativeQ<=1e-15,
    series:a.every(r=>r.sr.every(s=>s===0)),waveforms:nodes.every(k=>rms[k]<=.03)&&rms.i1<=1e-4&&rms.i2<=1e-4,
    gateCharge:near(qn,qr,1e-11,.05),nonzero:peak>1e-5};
   rec.evidence={samples:a.length,maxStep,rms,maxMirror,maxSense,maxKcl,maxOhm,maxPin,maxQ,maxQspan,maxCapQ,maxNativeQ,gateChargeNative:qn,gateChargeReference:qr,peakGateA:peak};
   rec.pass=Object.values(rec.checks).every(Boolean);
  }catch(e){rec.error=String(e.message??e);}
  finally{rec.errors=errors;rows.push(rec);console.log(JSON.stringify(rec));await page.close();}
 }
}catch(e){fatal=String(e.message??e);console.error(e);}
finally{
 if(browser)await browser.close();const expected=10,passed=rows.filter(r=>r.pass).length,pass=!fatal&&rows.length===expected&&passed===expected;
 await writeFile(root+'/report.json',JSON.stringify({pass,expected,observed:rows.length,passed,fatal,rows,scope:'Isolated nine-element Qucs auxiliary network at nominal temperature; no full MOSFET validation'},null,2));
 console.log(JSON.stringify({millerPass:pass,expected,observed:rows.length,passed,fatal}));if(!pass)process.exitCode=1;
}
