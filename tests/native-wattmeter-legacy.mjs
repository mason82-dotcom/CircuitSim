// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[
 {name:'positive DC',wf:0,amp:5,bias:0,duty:.5,reverse:false,meanSquare:25,min:5,max:5,mode:0},
 {name:'reversed DC current terminals',wf:0,amp:5,bias:0,duty:.5,reverse:true,meanSquare:25,min:5,max:5,mode:1},
 {name:'offset sine',wf:1,amp:4,bias:1,duty:.5,reverse:false,meanSquare:9,min:-3,max:5,mode:1},
 {name:'25 percent unipolar square',wf:2,amp:3,bias:3,duty:.25,reverse:false,meanSquare:9,min:0,max:6,mode:1}
].map(c=>({...c,id:'WattmeterElm',load:1000,frequency:100,dt:.000025}));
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
    if(!e)throw Error('Missing native wattmeter XML');
    doc.documentElement.setAttribute('ts',String(c.dt));
    e.setAttribute('x','96 96 224 96');e.setAttribute('w','64');e.setAttribute('meter',String(c.mode));
    const serialize=()=>new XMLSerializer().serializeToString(doc);
    await s.importCircuit(serialize(),false);
    const native=()=>w.__app.elmList.find(x=>x.getClassName()===c.id);
    const wm=native();
    if(!wm||wm.getPostCount()!==4)throw Error('Native wattmeter pin allocation mismatch');
    const coordinates=Array.from({length:4},(_,i)=>{const p=wm.getPost(i);return {x:p.x,y:p.y};});
    if(new Set(coordinates.map(p=>p.x+','+p.y)).size!==4)throw Error('Overlapping wattmeter pins');
    const elm=(tag,attrs)=>{const x=doc.createElement(tag);for(const [k,v] of Object.entries(attrs))x.setAttribute(k,String(v));doc.documentElement.appendChild(x);};
    const label=(x,y,nm)=>elm('ln',{x:[x,y,x+32,y].join(' '),f:0,te:nm});
    const names=c.reverse?['REF','RET','OUT','SUP']:['REF','RET','SUP','OUT'];
    coordinates.forEach(({x,y},i)=>label(x,y,names[i]));
    elm('R',{x:'640 64 640 32',f:0,wf:c.wf,fr:c.frequency,maxv:c.amp,bias:c.bias,dutyCycle:c.duty});label(640,64,'SUP');
    elm('r',{x:'640 224 704 224',f:0,r:c.load});label(640,224,'OUT');label(704,224,'RET');
    elm('g',{x:'960 400 960 416',f:0});label(960,400,'REF');
    await s.importCircuit(serialize(),false);
    const saved=s.exportCircuit(),param=parse(saved).documentElement.querySelector(p.tag);
    if(!param)throw Error('Missing exported legacy wattmeter');
    const params={width:Number(param.getAttribute('w')),mode:Number(param.getAttribute('meter')??0)};
    await s.importCircuit(saved,false);
    const meter=native(),res=s.getElements().find(x=>x.getType()==='ResistorElm');
    if(!meter||!res)throw Error('Native wattmeter reimport mismatch');
    const state={rows:[],done:false,error:null,params};w.__wattLegacy=state;
    const start=s.getTime();let last=start;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime();if(t<=last)return;last=t;
      if(t-start<.05)return;
      const v=n=>s.getNodeVoltage(n);
      const z={t:t-start,dt:s.getTimeStep(),sup:v('SUP'),out:v('OUT'),ret:v('RET'),ref:v('REF'),loadCurrent:res.getCurrent(),voltage:meter.getVoltageDiff(),current:meter.getCurrent(),power:meter.getPower(),average:meter.avgPower,cycle:meter.lastCycleTime,terminals:[0,1,2,3].map(i=>meter.getCurrentIntoNode(i))};
      if(!Object.values(z).flat().every(Number.isFinite))throw Error('Nonfinite wattmeter sample');
      state.rows.push(z);if(z.t>=.08)state.done=true;
      if(state.rows.length>2000)throw Error('Wattmeter sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>window.__wattLegacy?.done,null,{timeout:60000});
   const state=await page.evaluate(()=>{window.CircuitJS1.setSimRunning(false);window.CircuitJS1.ontimestep=null;return window.__wattLegacy;});
   const a=state.rows,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t,sign=c.reverse?-1:1,expected=sign*c.meanSquare/c.load;
   if(a.length<3)throw Error('Insufficient wattmeter samples: '+state.error);
   const maxResidual=Math.max(...a.map(z=>Math.abs(z.power-sign*z.sup*z.loadCurrent)));
   const maxMeanError=Math.max(...a.map(z=>Math.abs(z.average-expected)));
   const checks={
    errors:!state.error&&errors.length===0,coverage:a.length>=1190&&near(a.at(-1).t,.08,c.dt*2),
    params:state.params.width===64&&state.params.mode===c.mode,
    timing:a.every((z,i)=>near(z.dt,c.dt,1e-12)&&(i===0||near(z.t-a[i-1].t,c.dt,1e-10))),
    excitation:near(Math.min(...a.map(z=>z.sup)),c.min,.002)&&near(Math.max(...a.map(z=>z.sup)),c.max,.002),
    branch:a.every(z=>near(z.ref,0,1e-8)&&near(z.ret,z.ref,1e-8)&&near(z.sup,z.out,1e-8)&&near(z.loadCurrent,(z.out-z.ret)/c.load,1e-8)),
    polarity:a.every(z=>near(z.voltage,z.sup-z.ref,1e-8)&&near(z.current,sign*z.loadCurrent,1e-8)),
    terminalKcl:a.every(z=>z.terminals.every((i,j)=>near(i,[z.loadCurrent,-z.loadCurrent,-sign*z.loadCurrent,sign*z.loadCurrent][j],1e-8))),
    instantaneous:maxResidual<1e-8,
    average:maxMeanError<.0002,
    fullCycle:c.wf===0||a.every(z=>near(z.cycle,1/c.frequency,3*c.dt))
   };
   rows.push({...c,checks,evidence:{samples:a.length,expectedMeanW:expected,maxInstantResidualW:maxResidual,maxMeanErrorW:maxMeanError,first:a[0],last:a.at(-1)},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-wattmeter-legacy.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
