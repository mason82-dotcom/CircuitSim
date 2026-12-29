// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[{n:1,inverted:false,strobe:false},{n:2,inverted:true,strobe:false},{n:2,inverted:false,strobe:true},{n:4,inverted:true,strobe:true}].map(c=>{
 const words=1<<c.n,pairs=c.n<=2?Array.from({length:words*words},(_,i)=>[i%words,Math.floor(i/words)]):Array.from({length:words},(_,i)=>[i,((i<<1)|(i>>>3))^5]).map(([a,b])=>[a,b&15]);
 const phases=pairs.flatMap(([a,b])=>[0,1].flatMap(sel=>(c.strobe?[0,1]:[0]).map(strobe=>{
  const bits=Array.from({length:c.n},(_,i)=>[(a>>i)&1,(b>>i)&1]);
  const normal=bits.map(x=>strobe?0:x[sel]);
  return {inputs:[...bits.flat(),sel,...(c.strobe?[strobe]:[])],outputs:[...normal,...(c.inverted?normal.map(x=>1-x):[])]};
 })));
 return {...c,id:'GangedMultiplexerElm',phases,high:5,load:1000,flags:(c.inverted?2:0)|(c.strobe?4:0)};
});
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
    const parse=x=>new DOMParser().parseFromString(x,'application/xml'),doc=parse(p.xml),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Missing native ganged multiplexer XML');
    doc.documentElement.setAttribute('ts','0.000025');
    e.setAttribute('f',String((Number(e.getAttribute('f')??0)&~6)|c.flags));e.setAttribute('ct',String(c.n));e.setAttribute('hv',String(c.high));
    const serialize=()=>new XMLSerializer().serializeToString(doc);
    await s.importCircuit(serialize(),false);
    const native=()=>w.__app.elmList.find(x=>x.getClassName()===c.id);
    const chip=native(),inputIndices=[...Array.from({length:2*c.n+1},(_,i)=>i),...(c.strobe?[chip?.strobe]:[])],outputIndices=Array.from({length:c.n*(c.inverted?2:1)},(_,i)=>2*c.n+1+i);
    if(!chip||chip.getPostCount()!==inputIndices.length+outputIndices.length||inputIndices.some(i=>i<0)||inputIndices.some(i=>chip.pins[i].output)||outputIndices.some(i=>!chip.pins[i].output))throw Error('Native ganged mux pin allocation mismatch');
    const coordinates=Array.from({length:chip.getPostCount()},(_,i)=>{const p=chip.getPost(i);return {x:p.x,y:p.y};});
    if(new Set(coordinates.map(p=>p.x+','+p.y)).size!==coordinates.length)throw Error('Overlapping mux pins');
    const elm=(tag,attrs)=>{const n=doc.createElement(tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));doc.documentElement.appendChild(n);};
    const label=(x,y,nm)=>elm('ln',{x:[x,y,x+32,y].join(' '),f:0,te:nm});
    inputIndices.forEach((pin,i)=>{
     const p=coordinates[pin],x=1024+160*i;
     label(p.x,p.y,'IN'+i);elm('ExtVoltage',{x:x+' 64 '+x+' 32',f:0,wf:1,maxv:0,nm:'DRIVE'+i});label(x,64,'IN'+i);
    });
    outputIndices.forEach((pin,i)=>{
     const p=coordinates[pin],x=1024+160*i;
     label(p.x,p.y,'OUT'+i);elm('r',{x:x+' 224 '+(x+64)+' 224',f:0,r:c.load});label(x,224,'OUT'+i);label(x+64,224,'REF');
    });
    elm('g',{x:'1024 640 1024 656',f:0});label(1024,640,'REF');
    await s.importCircuit(serialize(),false);
    const saved=s.exportCircuit(),param=parse(saved).documentElement.querySelector(p.tag);
    if(!param)throw Error('Missing exported mux');
    const params={count:Number(param.getAttribute('ct')),flags:Number(param.getAttribute('f')??0),high:Number(param.getAttribute('hv')??5)};
    await s.importCircuit(saved,false);
    const dut=native(),rs=s.getElements().filter(x=>x.getType()==='ResistorElm');
    if(!dut||rs.length!==outputIndices.length||dut.getPostCount()!==coordinates.length)throw Error('Native mux roundtrip mismatch');
    const state={rows:[],done:false,error:null,params,pins:coordinates.length};w.__ganged=state;
    let index=0,steps=0,last=s.getTime(),prev=null;
    const drive=i=>c.phases[i].inputs.forEach((v,j)=>s.setExtVoltage('DRIVE'+j,c.high*v));drive(0);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime();if(t<=last)return;last=t;steps++;
      if(steps<7)return;
      const v=n=>s.getNodeVoltage(n),z={index,t,inputs:inputIndices.map((_,i)=>v('IN'+i)),outputs:outputIndices.map((_,i)=>v('OUT'+i)),currents:rs.map(r=>r.getCurrent()),native:outputIndices.map(i=>dut.nodes[i].v),ref:v('REF')};
      if(![...z.inputs,...z.outputs,...z.currents,...z.native,z.ref,z.t].every(Number.isFinite))throw Error('Nonfinite mux sample');
      if(steps===7){prev=z;return;}
      z.stable=!!prev&&z.outputs.every((x,i)=>Math.abs(x-prev.outputs[i])<1e-8);
      state.rows.push(z);index++;steps=0;prev=null;
      if(index===c.phases.length){state.done=true;return;}drive(index);
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>window.__ganged?.done,null,{timeout:60000});
   const state=await page.evaluate(()=>{window.CircuitJS1.setSimRunning(false);window.CircuitJS1.ontimestep=null;return window.__ganged;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   const failures=state.rows.filter((z,i)=>!c.phases[i]||z.index!==i||!z.inputs.every((v,j)=>near(v,c.phases[i].inputs[j]*c.high,1e-8))||!z.outputs.every((v,j)=>near(v,c.phases[i].outputs[j]*c.high,1e-8)&&near(v,z.native[j],1e-8)&&near(z.currents[j],v/c.load,1e-8))||!near(z.ref,0,1e-8)||!z.stable);
   const p=state.params,checks={errors:!state.error&&errors.length===0,coverage:state.rows.length===c.phases.length,params:p.count===c.n&&(p.flags&6)===c.flags&&p.high===c.high,truthTable:failures.length===0};
   rows.push({id:c.id,lanes:c.n,inverted:c.inverted,strobe:c.strobe,checks,evidence:{phases:state.rows.length,expectedPhases:c.phases.length,pins:state.pins,failures:failures.slice(0,8).map(z=>({actual:z,expected:c.phases[z.index]}))},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({id:c.id,lanes:c.n,inverted:c.inverted,strobe:c.strobe,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-ganged-multiplexer.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
