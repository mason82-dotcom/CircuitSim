// SPDX-License-Identifier: GPL-2.0-or-later
// Native chip state tests with measured external voltage levels and output loads.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const phase=(inputs,outputs,description)=>({inputs,outputs,description});
const msb=v=>[3,2,1,0].map(b=>(v>>b)&1),lsb=v=>msb(v).reverse();
const sync=[];
const s=(d,clk,clr,enp,load,ent,value,desc)=>sync.push(phase([...msb(d),clk,clr,enp,load,ent],[...msb(value),Number(value===15&&ent)],desc));
s(0,0,0,1,1,1,0,'clear');s(0,0,1,1,1,1,0,'release clear');
for(let i=1;i<=16;i++){s(0,1,1,1,1,1,i%16,'count '+i);s(0,0,1,1,1,1,i%16,'falling holds');}
s(0,1,1,0,1,1,0,'EnP inhibit');s(0,0,1,1,1,0,0,'EnT setup');s(0,1,1,1,1,0,0,'EnT inhibit');
s(15,0,1,0,0,1,0,'parallel load setup');s(15,1,1,0,0,1,15,'parallel load on rising');
s(15,1,1,0,0,0,15,'EnT gates carry');s(15,1,0,0,1,1,0,'asynchronous clear');
const updown=[];
const u=(d,up,down,clear,load,value,desc)=>updown.push(phase([...msb(d),up,down,clear,load],[...msb(value),Number(!(value===15&&!up)),Number(!(value===0&&!down))],desc));
u(0,0,0,1,1,0,'clear');u(0,0,0,0,1,0,'release');
for(let i=1;i<=16;i++){u(0,1,0,0,1,i%16,'up '+i);u(0,0,0,0,1,i%16,'up falling');}
for(let i=1;i<=16;i++){const value=(16-i)%16;u(0,0,1,0,1,value,'down '+i);u(0,0,0,0,1,value,'down falling');}
u(9,0,0,0,0,9,'asynchronous load');u(9,0,0,0,1,9,'load released');u(9,0,0,1,0,0,'clear overrides load');
const ripple=[];
const q=(d,c1,c2,load,clr,value,desc)=>ripple.push(phase([...lsb(d),c1,c2,load,clr],lsb(value),desc));
q(0,0,0,1,0,0,'clear');q(0,0,0,1,1,0,'release');
q(0,1,0,1,1,0,'clock1 rise');q(0,0,0,1,1,1,'clock1 fall toggles bit zero');
q(0,1,0,1,1,1,'clock1 rise holds');q(0,0,0,1,1,0,'clock1 fall again');
for(let i=1;i<=8;i++){q(0,0,1,1,1,2*((i-1)%8),'clock2 rise');q(0,0,0,1,1,2*(i%8),'clock2 falling ripple '+i);}
q(11,0,0,0,1,11,'asynchronous load');q(4,0,0,0,1,4,'transparent load');q(7,0,0,1,1,4,'load holds');q(7,0,0,0,0,0,'clear overrides load');
const cases=[
 {id:'Counter2Elm',inputPins:[4,5,6,7,8,9,10,12,13],outputPins:[0,1,2,3,11],phases:sync},
 {id:'Counter193Elm',inputPins:[4,5,6,7,8,9,10,11],outputPins:[0,1,2,3,12,13],phases:updown},
 {id:'Counter74177Elm',inputPins:[0,1,2,3,4,5,6,7],outputPins:[8,9,10,11],phases:ripple}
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
    const drive=i=>phases[i].inputs.forEach((v,j)=>s.setExtVoltage('STEP'+j,v*5));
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
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__sequence?.done,null,{timeout:90000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__sequence;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   for(const a of v.rows){
    const p=c.phases[a.index];
    const checks={inputs:a.inputs.every((x,i)=>near(x,p.inputs[i]*5,.001)),outputs:a.outputs.every((x,i)=>near(x,p.outputs[i]*5,.001)),currents:a.currents.every((x,i)=>near(x,p.outputs[i]*.005,1e-7)),ground:near(a.ref,0,.001)};
    rows.push({id:c.id,description:p.description,expected:p,actual:a,checks,pass:Object.values(checks).every(Boolean)&&!v.error&&errors.length===0});
   }
   if(v.error||v.rows.length!==c.phases.length||errors.length)rows.push({id:c.id,pass:false,error:v.error??'Incomplete phases or browser errors',errors});
  }catch(e){rows.push({id:c.id,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify({id:c.id,expected:c.phases.length,passed:rows.filter(r=>r.id===c.id&&r.pass).length,failed:rows.filter(r=>r.id===c.id&&!r.pass)}));
 }
}finally{
 const expected=cases.reduce((n,c)=>n+c.phases.length,0),pass=rows.length===expected&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-preset-counters.json',JSON.stringify({pass,expected,rows,blocked},null,2));await browser.close();
 console.log(JSON.stringify({expected,passed:rows.filter(r=>r.pass).length,failed:rows.filter(r=>!r.pass).length}));
 if(!pass)process.exitCode=1;
}
