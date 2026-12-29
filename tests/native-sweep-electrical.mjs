// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {sweepReference} from '../web/native-sweep-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
// Non-integral sweep length deliberately avoids a floating-point equality
// decision at the upper and lower frequency boundaries.
const cases=[false,true].flatMap(logarithmic=>[false,true].flatMap(bidirectional=>[2**-15,2**-16].map(dt=>({id:'SweepElm',logarithmic,bidirectional,dt,min:128,max:512,amplitude:3,duration:2**-7+2**-19,load:1000}))));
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
    if(p.posts!==1)throw Error('Native sweep geometry mismatch');
    const parse=x=>new w.DOMParser().parseFromString(x,'application/xml'),doc=parse(p.xml),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Missing native sweep XML');
    doc.documentElement.setAttribute('ts',String(c.dt));
    for(const [k,v] of Object.entries({f:(c.logarithmic?1:0)|(c.bidirectional?2:0),mi:c.min,ma:c.max,mv:c.amplitude,sw:c.duration}))e.setAttribute(k,String(v));
    const label=(x,y,nm)=>'<ln x="'+[x,y,x+32,y].join(' ')+'" f="0" te="'+nm+'"/>';
    const {x,y}=p.coordinates[0],parts=[label(x,y,'SIG'),'<r x="640 400 704 400" f="0" r="'+c.load+'"/>',label(640,400,'SIG'),label(704,400,'REF'),'<g x="960 720 960 736" f="0"/>',label(960,720,'REF')];
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),dut=es.find(x=>x.getType()===c.id),res=es.find(x=>x.getType()==='ResistorElm');
    if(!dut||!res)throw Error('Native sweep import mismatch');
    const saved=parse(s.exportCircuit()).documentElement.querySelector(p.tag),state={rows:[],done:false,error:null,params:Object.fromEntries([...saved.attributes].map(a=>[a.name,a.value]))};w.__sweep=state;
    const start=s.getTime(),count=2*Math.ceil(c.duration/c.dt);let last=start;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const z={t:now-start,voltage:s.getNodeVoltage('SIG'),native:dut.getVoltage(0),ref:s.getNodeVoltage('REF'),current:res.getCurrent(),dt:s.getTimeStep()};
      if(!Object.values(z).every(Number.isFinite))throw Error('Nonfinite sweep sample');
      state.rows.push(z);if(state.rows.length===count)state.done=true;
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__sweep?.done,null,{timeout:60000});
   const state=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__sweep;});
   const a=state.rows,p=state.params,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   if(a.length<3)throw Error('Insufficient sweep samples: '+state.error);
   const expected=sweepReference(c,a.length),maxError=Math.max(...a.map((z,i)=>Math.abs(z.voltage-expected[i].voltage)));
   const checks={errors:errors.length===0&&!state.error,coverage:a.length===2*Math.ceil(c.duration/c.dt),params:Number(p.mi)===c.min&&Number(p.ma)===c.max&&Number(p.mv)===c.amplitude&&Number(p.sw)===c.duration&&(Number(p.f??0)&3)===((c.logarithmic?1:0)|(c.bidirectional?2:0)),timing:a.every((z,i)=>near(z.t,(i+1)*c.dt,1e-12)&&near(z.dt,c.dt,1e-12)),ground:a.every(z=>near(z.ref,0,1e-8)),branch:a.every(z=>near(z.native,z.voltage,1e-8)&&near(z.current,z.voltage/c.load,1e-8)),waveform:maxError<1e-6,amplitude:Math.max(...a.map(z=>z.voltage))>c.amplitude*.99&&Math.min(...a.map(z=>z.voltage))<-c.amplitude*.99};
   rows.push({...c,checks,evidence:{samples:a.length,maxWaveformErrorV:maxError,first:a[0],last:a.at(-1),firstSweepSteps:Math.ceil(c.duration/c.dt)},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-sweep-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
