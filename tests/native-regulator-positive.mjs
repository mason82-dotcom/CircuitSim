// SPDX-License-Identifier: GPL-2.0-or-later
// Independent generic series regulator, NOT a reconstruction of a 7805.
// Retain the deliberately failing original synthetic follower in browser.mjs.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {linearDrive} from '../web/native-opamp-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[8,12,16].flatMap(vin=>[2.5e-6,1.25e-6].map(dt=>({vin,dt})));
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
    const previews=[];
    for(const id of ['OpAmpElm','NTransistorElm','AnalogSwitchElm'])previews.push(await s.csConstructPreview(id));
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const names=[['FB','VREF','DRIVE'],['BASE','SUP','OUT'],['OUT','REF','CTRL']];
    const attrs=[{ma:c.vin,mi:0,ga:1000},{pn:1,be:100,mo:'default'},{f:0,ron:100,roff:1000,th:2.5}];
    // Native pin identities, translated to disjoint coordinates. Preserve
    // element-specific XML flags except the explicitly set switch flags.
    previews.forEach((p,i)=>{
     if(p.posts!==3||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native regulator pin geometry mismatch');
     const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
     if(!e)throw Error('Missing native preview XML');
     const xy=e.getAttribute('x').trim().split(/\s+/).map(Number),dx=i*240;
     if(xy.length!==4||xy.some(v=>!Number.isFinite(v)))throw Error('Native preview coordinates invalid');
     e.setAttribute('x',xy.map((v,j)=>j%2?v:v+dx).join(' '));
     for(const [k,v] of Object.entries(attrs[i]))e.setAttribute(k,String(v));
     parts.push(new w.XMLSerializer().serializeToString(e));
     p.coordinates.forEach(({x,y},j)=>parts.push(label(x+dx,y,names[i][j])));
    });
    const rail=(x,name,v)=>parts.push(add('R',x+' 320 '+x+' 288',0,'wf="0" maxv="'+v+'"'),label(x,320,name));
    rail(96,'SUP',c.vin);rail(320,'VREF',2.5);
    parts.push(add('ExtVoltage','544 320 544 288',0,'wf="1" maxv="0" nm="LOAD_STEP"'),label(544,320,'CTRL'));
    const res=(x,a,b,r)=>parts.push(add('r',x+' 432 '+(x+64)+' 432',0,'r="'+r+'"'),label(x,432,a),label(x+64,432,b));
    res(96,'DRIVE','BASE',100);res(320,'OUT','FB',10000);res(544,'FB','REF',10000);
    parts.push(add('g','768 432 768 448',0,''),label(768,432,'REF'));
    const xml='<cir f="1" ts="'+c.dt+'" ic="10" cb="50" pb="50" vr="5">'+parts.join('')+'</cir>';
    await s.importCircuit(xml,false);
    const es=s.getElements(),sw=es.find(e=>e.getType()==='AnalogSwitchElm');
    if(!sw||es.filter(e=>e.getType()==='TransistorElm').length!==1||es.filter(e=>e.getType()==='OpAmpElm').length!==1||es.filter(e=>e.getType()==='ResistorElm').length!==3)throw Error('Native regulator circuit import mismatch');
    s.setExtVoltage('LOAD_STEP',0);
    const start=s.getTime(),state={samples:[],last:-Infinity,phase:0,done:false,error:null};w.__positiveReg=state;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime()-start;if(t<=state.last)return;state.last=t;
      if(t<.003)return;
      const v=n=>s.getNodeVoltage(n);
      const row=[t,v('SUP'),v('OUT'),v('REF'),sw.getCurrent(),v('CTRL'),v('FB'),v('VREF'),v('DRIVE'),v('BASE')];
      if(!row.every(Number.isFinite))throw Error('Nonfinite regulator sample');
      state.samples.push(row);
      if(state.phase===0&&t>=.004){state.phase=1;s.setExtVoltage('LOAD_STEP',5);}
      if(state.phase===1&&t>=.008){state.phase=2;s.setExtVoltage('LOAD_STEP',0);}
      if(t>=.012)state.done=true;
      if(state.samples.length>20000)throw Error('Sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__positiveReg?.done,null,{timeout:90000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__positiveReg;});
   const a=v.samples,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   let currentError=0,feedbackError=0,previous=null,edges=[],step=true,sources=true;
   const settled=[[],[],[]];
   for(const [t,vin,out,ground,i,ctrl,fb,ref,drive,base] of a){
    const high=ctrl>2.5;
    sources&&=near(vin,c.vin,.001)&&near(ground,0,.001)&&near(ref,2.5,.001)&&(near(ctrl,0,.001)||near(ctrl,5,.001));
    currentError=Math.max(currentError,Math.abs(i-out/(high?100:1000)));
    feedbackError=Math.max(feedbackError,Math.abs(fb-out/2));
    if(previous){step&&=t>previous.t&&t-previous.t<=c.dt*1.001;if(high!==previous.high)edges.push({t,high});}
    previous={t,high};
    const phase=t<.004?0:t>=.006&&t<.008?1:t>=.010?2:-1;
    if(phase>=0)settled[phase].push({out,drive,fb,base});
   }
   const minV=Math.min(...a.map(x=>x[2])),maxV=Math.max(...a.map(x=>x[2]));
   const means=settled.map(p=>p.length?p.reduce((s,x)=>s+x.out,0)/p.length:null);
   const steadySamples=settled.flat();
   const diagnostics={
    maxDriveResidualV:Math.max(...steadySamples.map(x=>Math.abs(x.drive-linearDrive({gain:1000,high:c.vin,low:0,plus:2.5,minus:x.fb})))),
    minVbe:Math.min(...steadySamples.map(x=>x.base-x.out)),maxVbe:Math.max(...steadySamples.map(x=>x.base-x.out)),
    phaseCounts:settled.map(p=>p.length)
   };
   const checks={coverage:a.length>=1000&&!v.error&&a[0][0]<=.003+2*c.dt&&a.at(-1)[0]>=.012-c.dt,step,sources,
    edges:edges.length===2&&edges[0].high&&!edges[1].high&&near(edges[0].t,.004,3*c.dt)&&near(edges[1].t,.008,3*c.dt),
    current:currentError<=1e-7,feedback:feedbackError<=.001,transient:minV>=4.5&&maxV<=5.5,
    steady:settled.every(p=>p.length>=100&&p.every(x=>x.out>=4.75&&x.out<=5.25&&near(x.drive,linearDrive({gain:1000,high:c.vin,low:0,plus:2.5,minus:x.fb}),.05)&&x.base-x.out>.4&&x.base-x.out<1)),
    loadRegulation:means.every(Number.isFinite)&&Math.max(...means)-Math.min(...means)<=.05,errors:errors.length===0};
   rows.push({...c,checks,diagnostics,means,minV,maxV,currentErrorA:currentError,feedbackErrorV:feedbackError,edges,samples:a.length,error:v.error,errors,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const refinement=[8,12,16].map(vin=>{
  const [a,b]=rows.filter(r=>r.vin===vin);
  if(!a?.pass||!b?.pass)return {vin,pass:false};
  const meanDeltaV=Math.max(...a.means.map((x,i)=>Math.abs(x-b.means[i])));
  const peakDeltaV=Math.max(Math.abs(a.minV-b.minV),Math.abs(a.maxV-b.maxV));
  return {vin,meanDeltaV,peakDeltaV,pass:meanDeltaV<=.01&&peakDeltaV<=.05};
 });
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&refinement.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-regulator-positive.json',JSON.stringify({pass,rows,refinement,blocked,model:'generic series feedback; not 7805'},null,2));await browser.close();
 console.log(JSON.stringify({pass,refinement}));if(!pass)process.exitCode=1;
}
