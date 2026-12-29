// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {interpolatedAudio,audioMeans,normalizedPCM} from '../web/native-audio-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[8000,16000].flatMap(rate=>[false,true].map(wrap=>({rate,wrap,dt:1/(rate*4),duration:wrap?.0625:.125,runTime:.09,start:wrap?.0075:0,voltage:2.5,load:1000,signalLength:Math.floor(rate*.073)})));
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/circuitjs.html?uitest');
   await page.waitForFunction(()=>window.__app&&typeof window.CircuitJS1?.csConstructPreview==='function');
   await page.evaluate(async c=>{
    const w=window,s=w.CircuitJS1;s.setSimRunning(false);
    const input=await s.csConstructPreview('AudioInputElm'),output=await s.csConstructPreview('AudioOutputElm');
    if(input.posts!==1||output.posts!==1)throw Error('Native audio geometry mismatch');
    const parse=x=>new DOMParser().parseFromString(x,'application/xml'),doc=parse(input.xml),e=doc.documentElement.querySelector(input.tag),r=parse(output.xml).documentElement.querySelector(output.tag);
    if(!e||!r)throw Error('Missing native audio XML');
    doc.documentElement.setAttribute('ts',String(c.dt));
    for(const [k,v] of Object.entries({ma:c.voltage,st:c.start,ir:0}))e.setAttribute(k,String(v));
    for(const [k,v] of Object.entries({x:'512 128 576 128',du:c.duration,sa:c.rate,la:1}))r.setAttribute(k,String(v));
    doc.documentElement.appendChild(doc.importNode(r,true));
    const label=(x,y,nm)=>'<ln x="'+[x,y,x+32,y].join(' ')+'" f="0" te="'+nm+'"/>';
    const p=input.coordinates[0],parts=[label(p.x,p.y,'SIG'),label(512,128,'SIG'),'<r x="640 400 704 400" f="0" r="'+c.load+'"/>',label(640,400,'SIG'),label(704,400,'REF'),'<g x="960 720 960 736" f="0"/>',label(960,720,'REF')];
    await s.importCircuit(new XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const native=w.__app.elmList,es=s.getElements(),source=native.find(x=>x.getClassName()==='AudioInputElm'),rec=native.find(x=>x.getClassName()==='AudioOutputElm'),res=es.find(x=>x.getType()==='ResistorElm');
    if(!source||!rec||!res)throw Error('Native audio fixture import mismatch');
    const data=Float32Array.from({length:c.signalLength},(_,i)=>.65*Math.sin(2*Math.PI*440*i/c.rate)+.2*Math.sin(2*Math.PI*970*i/c.rate));
    // Exercise the native post-decode callback. No external audio or device is used.
    source.fileName='cs-synthetic';source.setSamplingRate(c.rate);source.gotAudioData(data);source.reset();
    rec.reset();rec.setDataCount();
    const start=s.getTime(),state={rows:[],done:false,error:null,firstBoundary:rec.nextDataSample,start,initialOffset:source.timeOffset,params:{rate:source.samplingRate,outputRate:rec.samplingRate,amplitude:source.maxVoltage,duration:rec.duration,capacity:rec.dataCount,step:rec.sampleStep},buffer:null,url:null};w.__audioCheck=state;
    const play=w.HTMLMediaElement.prototype.play;
    let last=start;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const z={time:now,t:now-start,voltage:s.getNodeVoltage('SIG'),ref:s.getNodeVoltage('REF'),current:res.getCurrent(),offset:source.timeOffset,dt:s.getTimeStep()};
      if(!Object.values(z).every(Number.isFinite))throw Error('Nonfinite audio sample');
      state.rows.push(z);
      if(z.t>=c.runTime){
       const ct=rec.dataFull?rec.dataCount:rec.dataPtr,base=rec.dataFull?rec.dataPtr:0;
       state.buffer={full:rec.dataFull,ptr:rec.dataPtr,values:Array.from({length:ct},(_,i)=>rec.data[(base+i)%rec.dataCount])};
       // Run native normalization and WAV encoder but suppress sound playback.
       w.HTMLMediaElement.prototype.play=function(){return Promise.resolve();};
       try{rec.play();state.url=rec.getEditInfo(2)?.widget?.href??null;}finally{w.HTMLMediaElement.prototype.play=play;}
       state.done=true;
      }
      if(state.rows.length>10000)throw Error('Audio sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>window.__audioCheck?.done,null,{timeout:90000});
   const state=await page.evaluate(async()=>{
    const s=window.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;
    const q=window.__audioCheck;if(q.url)q.wav=Array.from(new Uint8Array(await(await fetch(q.url)).arrayBuffer()));return q;
   });
   const a=state.rows,p=state.params,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   if(a.length<3||!state.buffer||!state.wav)throw Error('Insufficient native audio evidence: '+state.error);
   const data=Float32Array.from({length:c.signalLength},(_,i)=>.65*Math.sin(2*Math.PI*440*i/c.rate)+.2*Math.sin(2*Math.PI*970*i/c.rate));
   const maxInput=Math.max(...a.map((z,i)=>Math.abs(z.voltage-interpolatedAudio(data,c.rate,i===0?state.initialOffset:a[i-1].offset,c.voltage))));
   const means=audioMeans(a,state.firstBoundary,1/c.rate),expected=means.slice(-p.capacity),buf=state.buffer.values;
   const maxAverage=buf.length===expected.length?Math.max(...buf.map((x,i)=>Math.abs(x-expected[i]))):Infinity;
   const wav=Buffer.from(state.wav),head=wav.length>=44;
   const header=head&&wav.toString('ascii',0,4)==='RIFF'&&wav.toString('ascii',8,12)==='WAVE'&&wav.toString('ascii',12,16)==='fmt '&&wav.readUInt32LE(4)===wav.length-8&&wav.readUInt32LE(16)===16&&wav.readUInt16LE(20)===1&&wav.readUInt16LE(22)===1&&wav.readUInt32LE(24)===c.rate&&wav.readUInt32LE(28)===2*c.rate&&wav.readUInt16LE(32)===2&&wav.readUInt16LE(34)===16&&wav.toString('ascii',36,40)==='data'&&wav.readUInt32LE(40)===2*buf.length&&wav.length===44+2*buf.length;
   const pcm=normalizedPCM(buf,c.rate);
   const common={errors:errors.length===0&&!state.error,coverage:a.at(-1).t>=c.runTime&&a.length>=Math.floor(c.runTime/c.dt)-1,timing:a.every((z,i)=>near(z.t,(i+1)*c.dt,1e-10)&&near(z.dt,c.dt,1e-12)),ground:a.every(z=>near(z.ref,0,1e-8)),branch:a.every(z=>near(z.current,z.voltage/c.load,1e-8))};
   const inputChecks={...common,parameters:p.rate===c.rate&&p.amplitude===c.voltage&&near(state.initialOffset,c.start,1e-12),interpolation:maxInput<1e-6,silence:a.slice(-20).every(z=>near(z.voltage,0,1e-8)),excitation:Math.max(...a.map(z=>z.voltage))>1&&Math.min(...a.map(z=>z.voltage))<-1};
   const outputChecks={...common,parameters:p.outputRate===c.rate&&p.duration===c.duration&&p.capacity===Math.floor(c.rate*c.duration)&&near(p.step,1/c.rate,1e-12),averaging:maxAverage<1e-10,ring:state.buffer.full===c.wrap&&state.buffer.ptr===means.length%p.capacity,header,pcm:header&&pcm.every((x,i)=>wav.readInt16LE(44+2*i)===x)};
   for(const [id,checks] of [['AudioInputElm',inputChecks],['AudioOutputElm',outputChecks]])rows.push({id,...c,checks,evidence:{accepted:a.length,recorded:means.length,retained:buf.length,maxInputErrorV:maxInput,maxAverageErrorV:maxAverage,wavBytes:wav.length,pcmSamples:pcm.length},pass:Object.values(checks).every(Boolean)});
  }catch(e){for(const id of ['AudioInputElm','AudioOutputElm'])rows.push({id,...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.slice(-2)));
 }
}finally{
 const pass=rows.length===2*cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-audio-io.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
