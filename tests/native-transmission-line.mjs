// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {matchedSourceStep} from '../web/native-transmission-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[25,50,100].flatMap(load=>[2**-20,2**-21].map(dt=>({id:'TransLineElm',voltage:6,Z0:50,load,delay:2**-14,dt})));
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
    const p=await s.csConstructPreview(c.id),src=await s.csConstructPreview('ExtVoltageElm');
    if(p.posts!==4||new Set(p.coordinates.map(q=>q.x+','+q.y)).size!==4||src.posts!==1)throw Error('Native transmission-line geometry mismatch');
    const parse=x=>new w.DOMParser().parseFromString(x,'application/xml');
    const doc=parse(p.xml),e=doc.documentElement.querySelector(p.tag),srcEl=parse(src.xml).documentElement.querySelector(src.tag);
    if(!e||!srcEl)throw Error('Native transmission fixture XML missing');
    doc.documentElement.setAttribute('ts',String(c.dt));
    e.setAttribute('de',String(c.delay));e.setAttribute('im',String(c.Z0));
    srcEl.setAttribute('x','512 64 512 32');srcEl.setAttribute('nm','TL_STEP');srcEl.setAttribute('ir','0');srcEl.setAttribute('wf','1');
    doc.documentElement.appendChild(doc.importNode(srcEl,true));
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,['REF','REF','IN','OUT'][i])));
    parts.push(label(512,64,'DRIVE'),add('r','512 400 576 400',0,'r="'+c.Z0+'"'),label(512,400,'DRIVE'),label(576,400,'IN'),
      add('r','640 464 704 464',0,'r="'+c.load+'"'),label(640,464,'OUT'),label(704,464,'REF'),
      add('g','960 720 960 736',0,''),label(960,720,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()===c.id),rs=es.filter(e=>e.getType()==='ResistorElm');
    if(!device||rs.length!==2)throw Error('Native transmission fixture import mismatch');
    const saved=parse(s.exportCircuit()).documentElement.querySelector(p.tag);
    const state={samples:[],done:false,error:null,params:Object.fromEntries([...saved.attributes].map(a=>[a.name,a.value])),edge:null};w.__line=state;
    s.setExtVoltage('TL_STEP',0);
    const start=s.getTime();let last=start;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const v=n=>s.getNodeVoltage(n);
      const z={t:now-start,drive:v('DRIVE'),input:v('IN'),out:v('OUT'),ref:v('REF'),sourceI:rs[0].getCurrent(),loadI:rs[1].getCurrent(),g0:device.getVoltage(0),g1:device.getVoltage(1),dt:s.getTimeStep()};
      if(!Object.values(z).every(Number.isFinite))throw Error('Nonfinite transmission sample');
      state.samples.push(z);
      if(state.edge===null&&z.t>=c.delay){state.edge=z.t;s.setExtVoltage('TL_STEP',c.voltage);}
      if(state.edge!==null&&z.t-state.edge>=3*c.delay)state.done=true;
      if(state.samples.length>2000)throw Error('Transmission sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__line?.done,null,{timeout:45000});
   const state=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__line;});
   const a=state.samples,p=state.params,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t,ref=matchedSourceStep(c);
   if(a.length<3||state.edge===null)throw Error('Insufficient line samples: '+state.error);
   const launch=a.find(z=>Math.abs(z.drive)>c.voltage/2);
   if(!launch)throw Error('No launched step');
   const window=(lo,hi)=>a.filter(z=>z.t-launch.t>=lo&&z.t-launch.t<=hi),guard=5*c.dt;
   const before=a.filter(z=>z.t<launch.t),outBefore=window(guard,c.delay-guard),between=window(c.delay+guard,2*c.delay-guard),after=window(2*c.delay+guard,3*c.delay-guard);
   const settled=(arr,input,out)=>arr.length>=4&&arr.every(z=>near(z.input,input,.001)&&near(z.out,out,.001));
   const arrival=a.find(z=>z.t>=launch.t&&Math.abs(z.out)>Math.abs(ref.loadVoltage)*.5);
   const returned=Math.abs(ref.reflected)>1e-9?a.find(z=>z.t>=launch.t+guard&&Math.abs(z.input-ref.incident)>Math.abs(ref.reflected)*.5):null;
   const checks={errors:errors.length===0&&!state.error,params:near(Number(p.de),c.delay,1e-15)&&Number(p.im)===c.Z0,
    timing:a.every(z=>near(z.dt,c.dt,c.dt*1e-6))&&a.slice(1).every((z,i)=>near(z.t-a[i].t,c.dt,c.dt*1e-6)),
    baseline:settled(before,0,0),incident:settled(outBefore,ref.incident,0),propagation:settled(between,ref.incident,ref.loadVoltage),reflection:settled(after,ref.inputVoltage,ref.loadVoltage),
    arrival:!!arrival&&near(arrival.t-launch.t,c.delay,3*c.dt),return:Math.abs(ref.reflected)<1e-9?a.filter(z=>z.t>=launch.t).every(z=>near(z.input,ref.incident,.001)):!!returned&&near(returned.t-launch.t,2*c.delay,3*c.dt),
    branch:a.every(z=>near(z.ref,0,1e-8)&&near(z.g0,0,1e-8)&&near(z.g1,0,1e-8)&&near(z.sourceI,(z.drive-z.input)/c.Z0,1e-8)&&near(z.loadI,z.out/c.load,1e-8)),
    load:after.length>0&&after.every(z=>near(z.loadI,ref.loadCurrent,1e-8))};
   rows.push({...c,checks,evidence:{samples:a.length,expected:ref,arrival:arrival?arrival.t-launch.t:null,returnTime:returned?returned.t-launch.t:null,windows:[before.length,outBefore.length,between.length,after.length],last:a.at(-1)},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-transmission-line.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
