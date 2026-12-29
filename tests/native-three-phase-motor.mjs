// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {motorMatrix,motorTorque,motorMechanicalStep,rotorEmfCoefficients,inferSpeed} from '../web/native-three-phase-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[1,-1].flatMap(sequence=>[50e-6,100e-6].map(dt=>({id:'ThreePhaseMotorElm',sequence,dt,Rs:.435,Rr:.816,Ls:.0294,Lr:.0297,Lm:.0287,J:.01,b:.05,frequency:50,amplitude:12,series:1})));
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csConstructPreview==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,c)=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);
    const p=await s.csConstructPreview(c.id);
    if(p.posts!==6||new Set(p.coordinates.map(q=>q.x+','+q.y)).size!==6)throw Error('Native motor geometry mismatch');
    const parse=x=>new w.DOMParser().parseFromString(x,'application/xml'),doc=parse(p.xml),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Native motor XML missing');
    doc.documentElement.setAttribute('ts',String(c.dt));
    for(const [k,v] of Object.entries({rs:c.Rs,rr:c.Rr,ls:c.Ls,lr:c.Lr,lm:c.Lm,j:c.J,b:c.b}))e.setAttribute(k,String(v));
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,i%2?'REF':'M'+Math.floor(i/2))));
    for(let i=0;i<3;i++){const x=512+160*i,y=400,phase=-c.sequence*i*2*Math.PI/3;
      parts.push(add('R',x+' 64 '+x+' 32',0,'wf="1" fr="'+c.frequency+'" maxv="'+c.amplitude+'" phaseShift="'+phase+'"'),label(x,64,'S'+i),
        add('r',x+' '+y+' '+(x+64)+' '+y,0,'r="'+c.series+'"'),label(x,y,'S'+i),label(x+64,y,'M'+i));}
    parts.push(add('g','1200 720 1200 736',0,''),label(1200,720,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(x=>x.getType()===c.id),rs=es.filter(x=>x.getType()==='ResistorElm');
    if(!device||device.getPostCount()!==6||rs.length!==3)throw Error('Native motor import mismatch');
    const saved=parse(s.exportCircuit()).documentElement.querySelector(p.tag),state={samples:[],done:false,error:null,params:Object.fromEntries([...saved.attributes].map(a=>[a.name,a.value]))};w.__motor=state;
    const start=s.getTime();let last=start;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const v=n=>s.getNodeVoltage(n),n=Array.from({length:13},(_,i)=>device.getVoltage(i)),row={t:now-start,ref:v('REF'),source:[0,1,2].map(i=>v('S'+i)),terminal:[0,1,2].map(i=>v('M'+i)),branch:rs.map(x=>x.getCurrent()),n};
      if(![row.t,row.ref,...row.source,...row.terminal,...row.branch,...row.n].every(Number.isFinite))throw Error('Nonfinite motor sample');
      state.samples.push(row);if(row.t>=.06)state.done=true;if(state.samples.length>2000)throw Error('Motor sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__motor?.done,null,{timeout:60000});
   const state=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__motor;});
   const a=state.samples,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t,m=motorMatrix(c);
   if(a.length<3)throw Error('Insufficient motor samples: '+state.error);
   const decode=z=>({i:[(z.n[0]-z.n[6])/c.Rs,(z.n[2]-z.n[8])/c.Rs,(z.n[4]-z.n[10])/c.Rs,z.n[9]/(1.5*c.Rr),z.n[12]/(1.5*c.Rr)],v:[z.n[6]-z.n[1],z.n[8]-z.n[3],z.n[10]-z.n[5],z.n[7]-z.n[9],z.n[11]-z.n[12]],emf:[z.n[7],z.n[11]]});
   let speed=0,maxFlux=0,maxKcl=0,maxOhm=0,maxEmf=0,maxSpeed=0,maxBalanced=0,maxPins=0,observable=0,peakTorque=0,peakCurrent=0,lastSpeed=null;
   for(let j=0;j<a.length;j++){
    const z=a[j],d=decode(z);
    maxBalanced=Math.max(maxBalanced,Math.abs(z.source.reduce((x,y)=>x+y,0)),Math.abs(d.i[0]+d.i[1]+d.i[2]));
    maxPins=Math.max(maxPins,...z.terminal.map((v,i)=>Math.abs(v-z.n[2*i])),...([1,3,5].map(i=>Math.abs(z.n[i]-z.ref))));
    maxKcl=Math.max(maxKcl,...z.branch.map((x,i)=>Math.abs(x-d.i[i])));
    maxOhm=Math.max(maxOhm,...z.branch.map((x,i)=>Math.abs(x-(z.source[i]-z.terminal[i])/c.series)));
    peakCurrent=Math.max(peakCurrent,...d.i.map(Math.abs));peakTorque=Math.max(peakTorque,Math.abs(motorTorque(d.i,c)));
    if(j===0)continue;
    const prev=decode(a[j-1]),dt=z.t-a[j-1].t;if(dt<=0||dt>c.dt*1.001)throw Error('Unexpected motor timestep');
    maxFlux=Math.max(maxFlux,...m.map((r,i)=>Math.abs(r.reduce((s,x,k)=>s+x*(d.i[k]-prev.i[k]),0)-dt*d.v[i])));
    speed=motorMechanicalStep(speed,prev.i,dt,c);
    const coeff=rotorEmfCoefficients(prev.i,c),inferred=inferSpeed(coeff,d.emf);
    maxEmf=Math.max(maxEmf,...d.emf.map((v,i)=>Math.abs(v-coeff[i]*speed)));
    if(inferred!==null){observable++;maxSpeed=Math.max(maxSpeed,Math.abs(inferred-speed));lastSpeed=inferred;}
   }
   const p=state.params,checks={errors:errors.length===0&&!state.error,coverage:a.length>=Math.floor(.06/c.dt)-2,parameters:[['rs','Rs'],['rr','Rr'],['ls','Ls'],['lr','Lr'],['lm','Lm'],['j','J'],['b','b']].every(([x,y])=>near(Number(p[x]),c[y],1e-12)),ground:a.every(z=>near(z.ref,0,1e-8)),balanced:maxBalanced<1e-6,pins:maxPins<1e-8,kcl:maxKcl<1e-7,ohm:maxOhm<1e-8,flux:maxFlux<1e-7,emf:maxEmf<1e-5,mechanical:observable>a.length*.8&&maxSpeed<1e-3&&lastSpeed!==null&&Math.abs(lastSpeed)>.01,excitation:peakCurrent>.1&&peakTorque>.001};
   rows.push({...c,checks,evidence:{samples:a.length,maxFluxVs:maxFlux,maxKclA:maxKcl,maxOhmA:maxOhm,maxPinsV:maxPins,maxBalanced,maxEmfV:maxEmf,maxSpeedRadPerSec:maxSpeed,peakTorqueNm:peakTorque,peakCurrentA:peakCurrent,observedSpeedRadPerSec:lastSpeed,predictedSpeedRadPerSec:speed},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 // Balanced phase reversal should reverse rotation, at the same numerical resolution.
 for(const dt of [...new Set(cases.map(c=>c.dt))]){
  const pair=rows.filter(r=>r.dt===dt),s=pair.map(r=>r.evidence?.observedSpeedRadPerSec);
  const mirror=pair.length===2&&s.every(Number.isFinite)&&Math.abs(s[0]+s[1])<1e-4&&s[0]*s[1]<0;
  for(const r of pair){r.checks={...r.checks,phaseReversal:mirror};r.pass=r.pass&&mirror;}
 }
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-three-phase-motor.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
