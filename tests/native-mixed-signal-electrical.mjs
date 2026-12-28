// SPDX-License-Identifier: GPL-2.0-or-later
// Native mixed-signal reference tests with actual voltages and output loads.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const phase=(inputs,outputs,description)=>({inputs,outputs,description});
// All phase inputs and outputs are volts, not binary flags.
// Native ADC truncates (2^N-1)*Vin/Vref. Both converters default to 4 bits.
const bits=v=>Array.from({length:4},(_,i)=>(v&(1<<i))?5:0);
const adc=[];
for(let code=0;code<16;code++){
 const vin=code===15?5:(code+.4)*5/15;
 adc.push(phase([vin,5],bits(code),'quantization code '+code));
}
adc.push(phase([-.5,5],bits(0),'negative input saturation'),phase([6,5],bits(15),'positive input saturation'),
 phase([1.25,2.5],bits(7),'half-scale reduced reference'),phase([2.5,2.5],bits(15),'full-scale reduced reference'));
const dac=Array.from({length:16},(_,code)=>phase([...bits(code),5],[5*code/15],'DAC code '+code));
dac.push(phase([...bits(7),2.5],[2.5*7/15],'reduced reference'),phase([...bits(15),2.5],[2.5],'reduced reference full scale'));
const mux=[];
for(let data=0;data<16;data++)for(let select=0;select<4;select++){
 const b=bits(data);mux.push(phase([...b,(select&1)?5:0,(select&2)?5:0],[b[select]],'data '+data+' select '+select));
}
const demux=[];
for(const input of [0,5])for(let select=0;select<4;select++)
 demux.push(phase([input,(select&1)?5:0,(select&2)?5:0],Array.from({length:4},(_,i)=>i===select?input:0),'input '+input+' select '+select));
const cases=[
 {id:'ADCElm',inputPins:[4,5],outputPins:[0,1,2,3],phases:adc},
 {id:'DACElm',inputPins:[0,1,2,3,5],outputPins:[4],phases:dac},
 {id:'MultiplexerElm',inputPins:[0,1,2,3,4,5],outputPins:[6],phases:mux},
 {id:'DeMultiplexerElm',inputPins:[6,4,5],outputPins:[0,1,2,3],phases:demux}
];
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csConstructPreview==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,{id,inputPins,outputPins,phases})=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);
    const p=await s.csConstructPreview(id),coords=p.coordinates;
    if(p.posts!==inputPins.length+outputPins.length||coords.some(c=>!c||!Number.isInteger(c.x)||!Number.isInteger(c.y)))throw Error('Unexpected default pin configuration');
    const add=(tag,x,flags,attrs)=>'<'+tag+' x="'+x+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const parts=[];
    inputPins.forEach((pin,i)=>{
     const {x,y}=coords[pin],sx=640+i*112;
     parts.push(label(x,y,'IN'+i),add('ExtVoltage',sx+' 64 '+sx+' 32',0,'wf="1" maxv="0" nm="STEP'+i+'"'),label(sx,64,'IN'+i));
    });
    outputPins.forEach((pin,i)=>{
     const {x,y}=coords[pin],sx=640+i*112;
     parts.push(label(x,y,'OUT'+i),add('r',sx+' 224 '+(sx+64)+' 224',0,'r="1000"'),label(sx,224,'OUT'+i),label(sx+64,224,'REF'));
    });
    parts.push(add('g','544 400 544 416',0,''),label(544,400,'REF'));
    await s.importCircuit(p.xml.replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),res=es.filter(e=>e.getType()==='ResistorElm');
    if(!es.some(e=>e.getType()===id)||res.length!==outputPins.length||es.filter(e=>e.getType()==='ExtVoltageElm').length!==inputPins.length)throw Error('Native bench import mismatch');
    let index=0,start=s.getTime(),last=start;
    const state={rows:[],done:false,error:null};w.__sequence=state;
    const drive=i=>phases[i].inputs.forEach((v,j)=>s.setExtVoltage('STEP'+j,v));
    drive(0);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime();if(t<=last)return;last=t;
      if(t-start<.0002)return;
      const v=n=>s.getNodeVoltage(n);
      state.rows.push({index,time:t,inputs:inputPins.map((_,i)=>v('IN'+i)),outputs:outputPins.map((_,i)=>v('OUT'+i)),currents:res.map(r=>r.getCurrent()),ref:v('REF')});
      index++;if(index===phases.length){state.done=true;return;}start=t;drive(index);
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__sequence?.done,null,{timeout:45000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__sequence;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   for(const a of v.rows){
    const p=c.phases[a.index];
    const checks={inputs:a.inputs.every((x,i)=>near(x,p.inputs[i],.001)),outputs:a.outputs.every((x,i)=>near(x,p.outputs[i],.001)),currents:a.currents.every((x,i)=>near(x,p.outputs[i]/1000,1e-7)),ground:near(a.ref,0,.001)};
    rows.push({id:c.id,description:p.description,expected:p,actual:a,checks,pass:Object.values(checks).every(Boolean)&&!v.error&&errors.length===0});
   }
   if(v.error||v.rows.length!==c.phases.length||errors.length)rows.push({id:c.id,pass:false,error:v.error??'Incomplete phases or browser errors',errors});
  }catch(e){rows.push({id:c.id,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify({id:c.id,expected:c.phases.length,passed:rows.filter(r=>r.id===c.id&&r.pass).length,failed:rows.filter(r=>r.id===c.id&&!r.pass)}));
 }
}finally{
 const expected=cases.reduce((n,c)=>n+c.phases.length,0),pass=rows.length===expected&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-mixed-signal-electrical.json',JSON.stringify({pass,expected,rows,blocked},null,2));await browser.close();
 console.log(JSON.stringify({expected,passed:rows.filter(r=>r.pass).length,failed:rows.filter(r=>!r.pass).length}));
 if(!pass)process.exitCode=1;
}
