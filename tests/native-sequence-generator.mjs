// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {packSequence,sequencePhases} from '../web/native-sequence-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=['10110001','1001101011010010111001001010110110011'].flatMap(bits=>[false,true].map(once=>({id:'SeqGenElm',bits,once,words:packSequence(bits),phases:sequencePhases(bits,once),load:1000,high:5})));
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
    if(p.posts!==3||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native sequence geometry mismatch');
    const parse=x=>new w.DOMParser().parseFromString(x,'application/xml'),doc=parse(p.xml),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Native sequence XML missing');
    const flags=Number(e.getAttribute('f')??0);
    e.setAttribute('f',String((flags|2|8)&~4|(c.once?4:0)));e.setAttribute('bc',String(c.bits.length));e.setAttribute('dt',c.words.join(' '));
    const label=(x,y,nm)=>'<ln x="'+[x,y,x+32,y].join(' ')+'" f="0" te="'+nm+'"/>';
    const parts=[];
    for(const [i,pin] of [0,2].entries()){
     const {x,y}=p.coordinates[pin],sx=1024+i*112;
     parts.push(label(x,y,'IN'+i),'<ExtVoltage x="'+sx+' 64 '+sx+' 32" f="0" wf="1" maxv="0" nm="STEP'+i+'"/>',label(sx,64,'IN'+i));
    }
    const {x,y}=p.coordinates[1];
    parts.push(label(x,y,'OUT'),'<r x="1024 224 1088 224" f="0" r="'+c.load+'"/>',label(1024,224,'OUT'),label(1088,224,'REF'),'<g x="896 640 896 656" f="0"/>',label(896,640,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),dut=es.find(x=>x.getType()===c.id),res=es.find(x=>x.getType()==='ResistorElm');
    if(!dut||!res||dut.getPostCount()!==3||es.filter(x=>x.getType()==='ExtVoltageElm').length!==2)throw Error('Native sequence import mismatch');
    const saved=parse(s.exportCircuit()).documentElement.querySelector(p.tag),state={rows:[],done:false,error:null,params:Object.fromEntries([...saved.attributes].map(a=>[a.name,a.value]))};w.__seqgen=state;
    let index=0,accepted=0,last=s.getTime(),prev=null;
    const drive=i=>c.phases[i].inputs.forEach((v,j)=>s.setExtVoltage('STEP'+j,c.high*v));
    drive(0);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime();if(t<=last)return;last=t;accepted++;
      if(accepted<7)return;
      const v=n=>s.getNodeVoltage(n),z={index,t,inputs:[v('IN0'),v('IN1')],out:v('OUT'),native:dut.getVoltage(1),current:res.getCurrent(),ref:v('REF')};
      if(![...z.inputs,z.out,z.native,z.current,z.ref,z.t].every(Number.isFinite))throw Error('Nonfinite sequence sample');
      if(accepted===7){prev=z;return;}
      z.stable=!!prev&&Math.abs(z.out-prev.out)<1e-8&&Math.abs(z.current-prev.current)<1e-9;
      state.rows.push(z);index++;accepted=0;prev=null;
      if(index===c.phases.length){state.done=true;return;}drive(index);
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__seqgen?.done,null,{timeout:90000});
   const state=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__seqgen;});
   const a=state.rows,p=state.params,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   const failures=a.filter((z,i)=>!c.phases[i]||z.index!==i||!z.inputs.every((v,j)=>near(v,c.phases[i].inputs[j]*c.high,.001))||!near(z.out,c.phases[i].expected*c.high,.001)||!near(z.native,z.out,1e-8)||!near(z.current,z.out/c.load,1e-8)||!near(z.ref,0,1e-8)||!z.stable);
   const checks={errors:errors.length===0&&!state.error,coverage:a.length===c.phases.length,params:Number(p.bc)===c.bits.length&&p.dt===c.words.join(' ')&&(Number(p.f)&14)===(10|(c.once?4:0)),waveform:failures.length===0};
   rows.push({id:c.id,bits:c.bits,once:c.once,checks,evidence:{phases:a.length,expectedPhases:c.phases.length,risingBits:a.filter(z=>c.phases[z.index]?.label.startsWith('rising ')).map(z=>Number(z.out>c.high/2)).join(''),failures:failures.slice(0,12).map(z=>({actual:z,expected:c.phases[z.index]}))},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({id:c.id,bits:c.bits,once:c.once,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-sequence-generator.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
