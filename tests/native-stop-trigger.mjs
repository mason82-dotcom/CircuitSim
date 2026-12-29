// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {expectedStop} from '../web/native-stop-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[0,1].flatMap(type=>[1,2].map(count=>{
 const active=type===0?3:1,inactive=type===0?1:3,threshold=2;
 const pulse=(v,n)=>Array(n).fill(v);
 const samples=[...pulse(active,8),...pulse(inactive,8),...pulse(active,2),...pulse(inactive,8),...pulse(threshold,6),...pulse(inactive,16),...pulse(active,6),...pulse(inactive,24)];
 return {id:'StopTriggerElm',type,count,threshold,duration:4,delay:8,dt:2**-14,samples,load:1000};
}));
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/circuitjs.html?uitest');
   await page.waitForFunction(()=>window.__app&&typeof window.CircuitJS1?.csConstructPreview==='function');
   await page.evaluate(async c=>{
    const w=window,s=w.CircuitJS1;s.setSimRunning(false);
    const p=await s.csConstructPreview(c.id);
    if(p.posts!==1)throw Error('Native stop trigger geometry mismatch');
    const parse=x=>new DOMParser().parseFromString(x,'application/xml'),doc=parse(p.xml),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Missing native stop trigger XML');
    doc.documentElement.setAttribute('ts',String(c.dt));
    for(const [k,v] of Object.entries({tv:c.threshold,tp:c.type,ct:c.count,rd:c.duration*c.dt,dl:c.delay*c.dt}))e.setAttribute(k,String(v));
    const label=(x,y,nm)=>'<ln x="'+[x,y,x+32,y].join(' ')+'" f="0" te="'+nm+'"/>';
    const p0=p.coordinates[0],parts=[label(p0.x,p0.y,'SIG'),'<ExtVoltage x="640 64 640 32" f="0" wf="1" maxv="'+c.samples[0]+'" nm="DRIVE"/>',label(640,64,'SIG'),'<r x="640 224 704 224" f="0" r="'+c.load+'"/>',label(640,224,'SIG'),label(704,224,'REF'),'<g x="960 400 960 416" f="0"/>',label(960,400,'REF')];
    await s.importCircuit(new XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const snapshot=s.exportCircuit(),param=parse(snapshot).documentElement.querySelector(p.tag);
    if(!param)throw Error('Missing stop trigger export');
    const params=Object.fromEntries([...param.attributes].map(a=>[a.name,a.value]));
    await s.importCircuit(snapshot,false);
    const trigger=w.__app.elmList.find(x=>x.getClassName()===c.id),res=s.getElements().find(x=>x.getType()==='ResistorElm');
    if(!trigger||!res)throw Error('Native trigger import mismatch');
    const start=s.getTime(),state={rows:[],done:false,error:null,params,start};w.__stopCheck=state;
    let last=start;
    s.setExtVoltage('DRIVE',c.samples[0]);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const z={t:now-start,voltage:s.getNodeVoltage('SIG'),current:res.getCurrent(),ref:s.getNodeVoltage('REF'),armed:trigger.armed,count:trigger.triggerCount,triggered:trigger.triggered,stopped:trigger.stopped};
      if(![z.t,z.voltage,z.current,z.ref].every(Number.isFinite))throw Error('Nonfinite trigger sample');
      state.rows.push(z);
      if(trigger.stopped){state.done=true;return;}
      if(state.rows.length>=c.samples.length){state.error='No native stop before stimulus end';state.done=true;s.setSimRunning(false);return;}
      s.setExtVoltage('DRIVE',c.samples[state.rows.length]);
     }catch(e){state.error=String(e.message??e);state.done=true;s.setSimRunning(false);}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>window.__stopCheck?.done||window.__app.elmList.some(x=>x.getClassName()==='StopTriggerElm'&&x.stopped),null,{timeout:60000});
   const state=await page.evaluate(()=>{
    const w=window,s=w.CircuitJS1,q=w.__stopCheck,t=w.__app.elmList.find(x=>x.getClassName()==='StopTriggerElm');
    q.final={t:s.getTime()-q.start,triggerTime:t.triggerTime-q.start,stopped:t.stopped,running:w.__app.simRunning,count:t.triggerCount};
    s.ontimestep=null;s.setSimRunning(false);return q;
   });
   const expected=expectedStop(c.samples,c),near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   if(!expected)throw Error('Invalid stop fixture reference');
   const a=state.rows,p=state.params,z=state.final;
   const checks={errors:!state.error&&errors.length===0,params:Number(p.tv)===c.threshold&&Number(p.tp??0)===c.type&&Number(p.ct)===c.count&&near(Number(p.rd),c.duration*c.dt,1e-12)&&near(Number(p.dl),c.delay*c.dt,1e-12),
    samples:a.length>=expected.tick-1&&a.length<=expected.tick+1,stimulus:a.every((x,i)=>near(x.voltage,c.samples[i],1e-8)&&near(x.ref,0,1e-8)&&near(x.current,x.voltage/c.load,1e-8)&&near(x.t,(i+1)*c.dt,1e-10)),
    initialIgnored:a.slice(0,8).every(x=>!x.armed&&!x.triggered&&x.count===0),shortRejected:a.slice(8,26).every(x=>!x.triggered&&x.count===0),
    noEarlyStop:a.slice(0,expected.tick-1).every(x=>!x.stopped),
    triggerTiming:near(z.triggerTime,expected.trigger*c.dt,c.dt/2),stopTiming:near(z.t,expected.tick*c.dt,c.dt),actualStop:z.stopped&&z.running===false&&z.count===0};
   rows.push({id:c.id,type:c.type,count:c.count,checks,evidence:{expected,actual:z,samples:a.length,events:a.filter((x,i)=>i===0||x.count!==a[i-1].count||x.triggered!==a[i-1].triggered)},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({id:c.id,type:c.type,count:c.count,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-stop-trigger.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
