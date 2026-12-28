// SPDX-License-Identifier: GPL-2.0-or-later
// Native electrical acceptance of the exported static candidate only.
// No inference of the original VoltSim pin geometry or adjustment behavior.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {makeTrimmerCandidate} from '../web/vsp-trimmer.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[0,.25,.5,.75,1].flatMap(turnPos=>['grounded-middle','floating-middle'].map(mode=>({turnPos,mode,maxCapacitance:100e-9,minCapacitance:10e-9,dt:5e-6})));
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   const candidate=makeTrimmerCandidate(c),C1=Math.max(100e-9*c.turnPos,10e-9),C2=Math.max(100e-9*(1-c.turnPos),10e-9);
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.getElements==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,{c,candidate})=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);
    const doc=new w.DOMParser().parseFromString(candidate.xml,'application/xml');
    doc.documentElement.setAttribute('ts',String(c.dt));
    const label=(x,y,nm)=>'<ln x="'+x+' '+y+' '+(x+32)+' '+y+'" f="0" te="'+nm+'"/>';
    const rail=(x,name,amplitude,phase)=>'<R x="'+x+' 64 '+x+' 32" f="0" wf="1" fr="100" maxv="'+amplitude+'" ph="'+phase+'"/>'+label(x,64,name);
    const grounded=c.mode==='grounded-middle';
    const parts=[rail(512,'TRIM_A',2,0)];
    if(grounded)parts.push(rail(656,'TRIM_B',1,0));
    parts.push('<g x="960 400 960 416" f="0"/>',label(960,400,grounded?'TRIM_M':'TRIM_B'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const caps=s.getElements().filter(e=>e.getType()==='CapacitorElm');
    const saved=new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml');
    const params=[...saved.documentElement.querySelectorAll('c')].map(e=>({c:Number(e.getAttribute('c')),f:Number(e.getAttribute('f'))}));
    if(caps.length!==2||params.length!==2)throw Error('Trimmer capacitor roundtrip failed');
    const start=s.getTime(),state={samples:[],last:-Infinity,done:false,error:null,params};w.__trim=state;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime()-start;if(t<=state.last)return;state.last=t;
      if(t<.01)return;
      const v=n=>s.getNodeVoltage(n);
      const row=[t,v('TRIM_A'),v('TRIM_B'),v('TRIM_M'),caps[0].getCurrent(),caps[1].getCurrent(),caps[0].getVoltageDiff(),caps[1].getVoltageDiff()];
      if(!row.every(Number.isFinite))throw Error('Nonfinite trimmer sample');
      state.samples.push(row);if(t>=.03)state.done=true;if(state.samples.length>6000)throw Error('Sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },{c,candidate});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__trim?.done,null,{timeout:60000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__trim;});
   const a=v.samples,grounded=c.mode==='grounded-middle',near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   let maxResidualA=0,maxChargeDriftC=0,maxKclA=0,maxStep=0;
   // For floating midpoint, free midpoint charge must remain constant.
   // Do not assume its initial absolute potential.
   const q0=a.length?C1*(a[0][3]-a[0][1])+C2*(a[0][3]-a[0][2]):0;
   for(let j=1;j<a.length;j++){
    const p=a[j-1],r=a[j],dt=r[0]-p[0];maxStep=Math.max(maxStep,dt);
    if(!(dt>0&&dt<=c.dt*1.001))throw Error('Unexpected accepted timestep');
    maxResidualA=Math.max(maxResidualA,Math.abs(r[4]-C1*(r[6]-p[6])/dt),Math.abs(r[5]-C2*(r[7]-p[7])/dt));
    if(!grounded){
     maxKclA=Math.max(maxKclA,Math.abs(r[4]+r[5]));
     maxChargeDriftC=Math.max(maxChargeDriftC,Math.abs(C1*(r[3]-r[1])+C2*(r[3]-r[2])-q0));
    }
   }
   const peak=(j)=>Math.max(...a.map(r=>r[j]))-Math.min(...a.map(r=>r[j]));
   const ceq=C1*C2/(C1+C2);
   const checks={
    coverage:a.length>=3500&&!v.error&&a.at(-1)?.[0]>=.03-c.dt,
    params:v.params.every((p,i)=>near(p.c,[C1,C2][i],1e-18)&&(p.f&2)===2),
    excitation:near(peak(1),4,.002)&&near(peak(2),grounded?2:0,.002),
    ground:a.every(r=>near(r[grounded?3:2],0,1e-8)),
    pins:a.every(r=>near(r[6],r[1]-r[3],1e-8)&&near(r[7],r[2]-r[3],1e-8)),
    charge:maxResidualA<1e-8,
    current:grounded?near(peak(4),4*2*Math.PI*100*C1,1e-7)&&near(peak(5),2*2*Math.PI*100*C2,1e-7):
      near(peak(4),4*2*Math.PI*100*ceq,1e-7)&&maxKclA<1e-9&&maxChargeDriftC<1e-10,
    errors:errors.length===0
   };
   rows.push({...c,checks,evidence:{C1,C2,ceq,maxResidualA,maxKclA,maxChargeDriftC,maxStep,samples:a.length},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-trimmer-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
