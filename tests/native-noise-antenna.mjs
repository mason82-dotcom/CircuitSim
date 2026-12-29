// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {noiseStatistics,antennaReference} from '../web/native-noise-antenna-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[
 ...[0,1.25].flatMap(bias=>[2**-17,2**-18].map(dt=>({id:'NoiseElm',bias,amplitude:2,dt,load:1000,ir:100,count:4097}))),
 ...[2**-17,2**-18].map(dt=>({id:'AntennaElm',dt,load:1000,ir:100,count:4096}))
];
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
    if(p.posts!==1)throw Error('Native signal source geometry mismatch');
    const parse=x=>new w.DOMParser().parseFromString(x,'application/xml'),doc=parse(p.xml),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Missing native signal source XML');
    doc.documentElement.setAttribute('ts',String(c.dt));e.setAttribute('ir',String(c.ir));
    if(c.id==='NoiseElm'){e.setAttribute('wf','6');e.setAttribute('maxv',String(c.amplitude));e.setAttribute('bias',String(c.bias));}
    const label=(x,y,nm)=>'<ln x="'+[x,y,x+32,y].join(' ')+'" f="0" te="'+nm+'"/>';
    const {x,y}=p.coordinates[0],parts=[label(x,y,'SIG'),'<r x="640 400 704 400" f="0" r="'+c.load+'"/>',label(640,400,'SIG'),label(704,400,'REF'),'<g x="960 720 960 736" f="0"/>',label(960,720,'REF')];
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),dut=es.find(x=>x.getType()===c.id||c.id==='NoiseElm'&&x.getType()==='RailElm'),res=es.find(x=>x.getType()==='ResistorElm');
    if(!dut||!res)throw Error('Native source import mismatch');
    const saved=parse(s.exportCircuit()).documentElement.querySelector(p.tag),state={rows:[],done:false,error:null,params:Object.fromEntries([...saved.attributes].map(a=>[a.name,a.value])),nativeType:dut.getType()};w.__sourceCheck=state;
    const start=s.getTime();let last=start;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const z={t:now-start,out:s.getNodeVoltage('SIG'),internal:dut.getVoltage(1),native:dut.getVoltage(0),ref:s.getNodeVoltage('REF'),current:res.getCurrent(),dt:s.getTimeStep()};
      if(!Object.values(z).every(Number.isFinite))throw Error('Nonfinite source sample');
      state.rows.push(z);if(state.rows.length===c.count)state.done=true;
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__sourceCheck?.done,null,{timeout:90000});
   const state=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__sourceCheck;});
   const a=state.rows,p=state.params,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   if(a.length<3)throw Error('Insufficient signal source samples: '+state.error);
   const checks={errors:errors.length===0&&!state.error,coverage:a.length===c.count,params:Number(p.ir)===c.ir,timing:a.every((z,i)=>near(z.t,(i+1)*c.dt,1e-12)&&near(z.dt,c.dt,1e-12)),ground:a.every(z=>near(z.ref,0,1e-8)),branch:a.every(z=>near(z.native,z.out,1e-8)&&near(z.current,z.out/c.load,1e-8)&&near(z.internal-z.out,z.current*c.ir,1e-8))};
   let evidence;
   if(c.id==='NoiseElm'){
    // Ignore the documented initial zero before the first random update.
    const normalized=a.slice(1).map(z=>(z.internal-c.bias)/c.amplitude),st=noiseStatistics(normalized);
    Object.assign(checks,{waveform:Number(p.wf)===6&&Number(p.maxv)===c.amplitude&&Number(p.bias??0)===c.bias,bounds:st.min>=-1-1e-12&&st.max<=1+1e-12,range:st.min<-.95&&st.max>.95,mean:Math.abs(st.mean)<.06,variance:Math.abs(st.variance-1/3)<.045,correlation:Math.abs(st.lagOne)<.08,variation:st.unique>normalized.length*.95});
    evidence={nativeType:state.nativeType,samples:a.length,normalizedStatistics:st};
   }else{
    const expected=antennaReference(c.dt,a.length),maxError=Math.max(...a.map((z,i)=>Math.abs(z.internal-expected[i]))),rms=Math.sqrt(a.reduce((s,z)=>s+z.internal*z.internal,0)/a.length);
    Object.assign(checks,{waveform:maxError<1e-6,excitation:rms>1&&rms<10});
    evidence={nativeType:state.nativeType,samples:a.length,maxWaveformErrorV:maxError,rmsV:rms,first:a[0],last:a.at(-1)};
   }
   rows.push({...c,checks,evidence,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-noise-antenna.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
