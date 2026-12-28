// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {makeDynamicTrimmerCandidate} from '../web/vsp-trimmer.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[5e-6,2.5e-6].flatMap(dt=>['grounded','floating'].map(mode=>({dt,mode})));
const changes=[.25,.75,0,1,.5];
const group='trimmer-test',max=100e-9,min=10e-9;
const law=(branch,p)=>Math.max(max*(branch===0?p:1-p),min);
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   const candidate=makeDynamicTrimmerCandidate({maxCapacitance:max,minCapacitance:min,turnPos:.5},group);
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csSetTrimmerPosition==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,{c,candidate,group,changes})=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);
    const doc=new w.DOMParser().parseFromString(candidate.xml,'application/xml');
    doc.documentElement.setAttribute('ts',String(c.dt));
    const label=(x,y,nm)=>'<ln x="'+x+' '+y+' '+(x+32)+' '+y+'" f="0" te="'+nm+'"/>';
    const rail=(x,name,v)=>'<R x="'+x+' 64 '+x+' 32" f="0" wf="0" maxv="'+v+'"/>'+label(x,64,name);
    const res=(x,a,b,r)=>'<r x="'+x+' 224 '+(x+64)+' 224" f="0" r="'+r+'"/>'+label(x,224,a)+label(x+64,224,b);
    const grounded=c.mode==='grounded';
    const parts=[rail(512,'SUPA',5),res(512,'SUPA','TRIM_A',1000)];
    if(grounded)parts.push(rail(656,'SUPB',2),res(656,'SUPB','TRIM_B',2000));
    parts.push('<g x="960 400 960 416" f="0"/>',label(960,400,grounded?'TRIM_M':'TRIM_B'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const caps=s.getElements().filter(e=>e.getType()==='CapacitorElm'),resistors=s.getElements().filter(e=>e.getType()==='ResistorElm');
    const info=()=>s.csTrimmers().filter(x=>x.group===group).sort((a,b)=>a.branch-b.branch);
    if(caps.length!==2||info().length!==2||resistors.length!==(grounded?2:1))throw Error('Dynamic candidate import mismatch');
    const before=JSON.stringify(info());let rejected=0;
    for(const [g,p] of [[group,-.1],[group,1.1],[group,NaN],['missing',.5]]){try{s.csSetTrimmerPosition(g,p);}catch{rejected++;}}
    if(rejected!==4||JSON.stringify(info())!==before)throw Error('Invalid setter changed state');
    const start=s.getTime(),state={samples:[],last:start,done:false,error:null,events:[],invalidRejected:rejected,roundtrip:null};w.__dynTrim=state;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime()-start;if(t<=state.last-start)return;state.last=t+start;
      const v=n=>s.getNodeVoltage(n),a=info();
      const row={t,va:v('TRIM_A'),vb:v('TRIM_B'),vm:v('TRIM_M'),sup:v('SUPA'),i:caps.map(e=>e.getCurrent()),voltage:caps.map(e=>e.getVoltageDiff()),r:resistors.map(e=>e.getCurrent()),info:a};
      if(![t,row.va,row.vb,row.vm,row.sup,...row.i,...row.voltage,...row.r].every(Number.isFinite)||a.length!==2)throw Error('Invalid trimmer sample');
      state.samples.push(row);
      const n=state.events.length;
      if(n<changes.length&&t>=(n+1)*.001){
       const accepted=info(),result=s.csSetTrimmerPosition(group,changes[n]),queued=info();
       state.events.push({t,target:changes[n],before:accepted,after:queued,result});
      }
      if(t>=.007)state.done=true;
      if(state.samples.length>5000)throw Error('Sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },{c,candidate,group,changes});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__dynTrim?.done,null,{timeout:60000});
   const v=await frame.evaluate(async(f,group)=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;
    const state=w.__dynTrim;
    if(!state.error){
      const xml=s.exportCircuit(),before=s.csTrimmers().filter(x=>x.group===group).sort((a,b)=>a.branch-b.branch);
      s.csSetTrimmerPosition(group,.9);
      const pendingXml=s.exportCircuit(),queued=s.csTrimmers().filter(x=>x.group===group);
      await s.importCircuit(pendingXml,false);
      state.roundtrip={sameXml:xml===pendingXml,before,queued,after:s.csTrimmers().filter(x=>x.group===group).sort((a,b)=>a.branch-b.branch)};
    }
    return state;
   },group);
   const a=v.samples,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   let maxResidualA=0,maxKclA=0,maxChargeDriftC=0,maxStep=0,maxBranchA=0,maxQResidual=0;
   const q0=a.length?-a[0].info.reduce((s,x,i)=>s+x.capacitance*a[0].voltage[i],0):0;
   for(let j=1;j<a.length;j++){
    const p=a[j-1],r=a[j],dt=r.t-p.t;maxStep=Math.max(maxStep,dt);
    if(!(dt>0&&dt<=c.dt*1.001))throw Error('Unexpected accepted timestep');
    for(let i=0;i<2;i++){
     const q=r.info[i].capacitance*r.voltage[i],prior=p.info[i].capacitance*p.voltage[i];
     maxResidualA=Math.max(maxResidualA,Math.abs(r.i[i]-(q-prior)/dt));
     maxQResidual=Math.max(maxQResidual,Math.abs(r.info[i].charge-q));
    }
    maxBranchA=Math.max(maxBranchA,Math.abs(r.i[0]-r.r[0]));
    if(c.mode==='floating'){
     maxKclA=Math.max(maxKclA,Math.abs(r.i[0]+r.i[1]));
     maxChargeDriftC=Math.max(maxChargeDriftC,Math.abs(-r.info.reduce((s,x,i)=>s+x.capacitance*r.voltage[i],0)-q0));
    }else maxBranchA=Math.max(maxBranchA,Math.abs(r.i[1]-r.r[1]));
   }
   const events=v.events,transition=events.length===changes.length&&events.every((e,i)=>{
    const next=a.find(r=>r.t>e.t);
    return e.target===changes[i]&&e.result.pending===true&&e.after.every((x,j)=>x.pending===e.target&&x.position===e.before[j].position&&x.charge===e.before[j].charge&&x.capacitance===e.before[j].capacitance)&&next?.info.every(x=>x.position===e.target&&x.pending===null);
   });
   const rt=v.roundtrip;
   const checks={
    coverage:a.length>=Math.floor(.007/c.dt)-2&&!v.error&&errors.length===0,invalid:v.invalidRejected===4,
    states:a.every(r=>r.info[0].position===r.info[1].position&&r.info.every(x=>x.pending===null&&near(x.capacitance,law(x.branch,x.position),1e-18))),
    transitions:transition,
    excitation:a.every(r=>near(r.sup,5,.001)&&near(r[c.mode==='grounded'?'vm':'vb'],0,1e-8)&&near(r.voltage[0],r.va-r.vm,1e-8)&&near(r.voltage[1],r.vb-r.vm,1e-8)),
    charge:maxResidualA<1e-8&&maxQResidual<1e-12,branch:maxBranchA<1e-8,
    floating:c.mode==='grounded'||maxKclA<1e-8&&maxChargeDriftC<1e-10,
    // At least one real non-zero current change, not a zero-voltage fixture.
    excitationAtChanges:events.some(e=>Math.abs(e.before[0].charge)>1e-8),
    roundtrip:!!rt&&rt.sameXml&&rt.queued.every(x=>x.pending===.9)&&rt.after.length===2&&rt.after.every((x,i)=>x.pending===null&&x.position===rt.before[i].position&&near(x.capacitance,rt.before[i].capacitance,1e-18)&&near(x.charge,rt.before[i].charge,1e-12))
   };
   rows.push({...c,checks,evidence:{samples:a.length,events:events.map(e=>({t:e.t,target:e.target})),maxResidualA,maxBranchA,maxKclA,maxChargeDriftC,maxQResidual,maxStep},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-dynamic-trimmer.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
