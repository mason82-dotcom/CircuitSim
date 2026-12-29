// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
// Binary-exact sample duration and step avoid fractional-boundary ambiguity.
const cases=[false,true].flatMap(repeat=>[2**-16,2**-17].map(dt=>({repeat,dt,sl:2**-10,scale:repeat?-2:1.5,capacity:repeat?75:2048,values:[1,2.5,-3],load:1000})));
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   // Use the upstream's explicit UI-test switch, not a production bridge.
   await page.goto(base+'/circuitjs.html?uitest');
   await page.waitForFunction(()=>window.__app&&typeof window.CircuitJS1?.csConstructPreview==='function');
   await page.evaluate(async c=>{
    const w=window,s=w.CircuitJS1;s.setSimRunning(false);
    const input=await s.csConstructPreview('DataInputElm'),rec=await s.csConstructPreview('DataRecorderElm');
    if(input.posts!==1||rec.posts!==1)throw Error('Native data geometry mismatch');
    const parse=x=>new DOMParser().parseFromString(x,'application/xml'),doc=parse(input.xml),e=doc.documentElement.querySelector(input.tag),r=parse(rec.xml).documentElement.querySelector(rec.tag);
    if(!e||!r)throw Error('Native data fixture XML missing');
    doc.documentElement.setAttribute('ts',String(c.dt));
    for(const [k,v] of Object.entries({f:c.repeat?256:0,sl:c.sl,sf:c.scale,ir:0}))e.setAttribute(k,String(v));
    r.setAttribute('x','512 128 576 128');r.setAttribute('dc',String(c.capacity));doc.documentElement.appendChild(doc.importNode(r,true));
    const label=(x,y,nm)=>'<ln x="'+[x,y,x+32,y].join(' ')+'" f="0" te="'+nm+'"/>';
    const p=input.coordinates[0],parts=[label(p.x,p.y,'SIG'),label(512,128,'SIG'),'<r x="640 400 704 400" f="0" r="'+c.load+'"/>',label(640,400,'SIG'),label(704,400,'REF'),'<g x="960 720 960 736" f="0"/>',label(960,720,'REF')];
    await s.importCircuit(new XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const native=w.__app.elmList,es=s.getElements(),source=native.find(x=>x.getClassName()==='DataInputElm'),recorder=native.find(x=>x.getClassName()==='DataRecorderElm'),res=es.find(x=>x.getType()==='ResistorElm');
    if(!source||!recorder||!res)throw Error('Native data fixture import mismatch');
    const sampleText='# example\n1\n\n2.5\n# comment\n-3\n';
    source.doLoadCallback(sampleText,'cs-reference.txt');
    const state={done:false,error:null,rows:[],loaded:{data:[...source.data],name:source.fileName,scale:source.scaleFactor,sl:source.sampleLength,repeat:source.doesRepeat()},buffer:null,exportText:null};w.__dataCheck=state;
    const start=s.getTime();let last=start;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const z={t:now-start,v:s.getNodeVoltage('SIG'),ref:s.getNodeVoltage('REF'),current:res.getCurrent(),recorded:recorder.data[(recorder.dataPtr-1+recorder.dataCount)%recorder.dataCount],dt:s.getTimeStep()};
      if(!Object.values(z).every(Number.isFinite))throw Error('Nonfinite data sample');
      state.rows.push(z);
      if(z.t>=c.sl*7){
       state.buffer={full:recorder.dataFull,ptr:recorder.dataPtr,count:recorder.dataCount,info:recorder.getInfoJS()};
       // Build exactly the same downloadable Blob as the native properties dialog.
       const link=recorder.getEditInfo(1).widget;
       state.url=link.href;state.filename=link.getAttribute('download');state.done=true;
      }
      if(state.rows.length>1500)throw Error('Data sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>window.__dataCheck?.done,null,{timeout:45000});
   const state=await page.evaluate(async()=>{
    const s=window.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;
    const q=window.__dataCheck;if(q.url)q.exportText=await (await fetch(q.url)).text();return q;
   });
   const a=state.rows,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   if(a.length<3||!state.buffer||!state.exportText)throw Error('Missing native data evidence: '+state.error);
   const steps=Math.round(c.sl/c.dt),lines=state.exportText.trim().split(/\r?\n/),values=lines.slice(1).map(Number);
   const expected=a.slice(-c.capacity).map(z=>z.v);
   // Samples are captured after the accepted step; playback is evaluated at
   // the beginning of that step. Compare the full run including repeat edges.
   const playback=a.every((z,j)=>{
    const k=Math.floor(j/steps),index=c.repeat?k%c.values.length:Math.min(k,c.values.length-1);
    return near(z.v,c.values[index]*c.scale,1e-8);
   });
   const common={errors:errors.length===0&&!state.error,coverage:a.length===7*steps,timing:a.every((z,i)=>near(z.t,(i+1)*c.dt,1e-12)&&near(z.dt,c.dt,1e-12)),ground:a.every(z=>near(z.ref,0,1e-8)),branch:a.every(z=>near(z.current,z.v/c.load,1e-8))};
   const inputChecks={...common,parser:JSON.stringify(state.loaded.data)===JSON.stringify(c.values)&&state.loaded.name==='cs-reference',params:state.loaded.scale===c.scale&&state.loaded.sl===c.sl&&state.loaded.repeat===c.repeat,playback};
   const recorderChecks={...common,recorded:a.every(z=>near(z.recorded,z.v,1e-10)),count:state.buffer.count===c.capacity&&state.buffer.full===(a.length>=c.capacity)&&state.buffer.ptr===a.length%c.capacity,header:lines[0]==='# time step = '+c.dt+' sec',filename:/^data-\d{8}-\d{4}\.circuitjs\.txt$/.test(state.filename),export:values.length===expected.length&&values.every((x,i)=>near(x,expected[i],1e-10))};
   for(const [id,checks] of [['DataInputElm',inputChecks],['DataRecorderElm',recorderChecks]])rows.push({id,...c,checks,evidence:{samples:a.length,loaded:state.loaded,buffer:state.buffer,exported:values.length,header:lines[0],first:values[0],last:values.at(-1)},pass:Object.values(checks).every(Boolean)});
  }catch(e){for(const id of ['DataInputElm','DataRecorderElm'])rows.push({id,...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.slice(-2)));
 }
}finally{
 const pass=rows.length===2*cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-data-io.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
