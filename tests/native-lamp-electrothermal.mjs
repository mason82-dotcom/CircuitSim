// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {filamentResistance,filamentStep} from '../web/native-lamp-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[{voltage:12,power:6,warm:.4,cool:.4},{voltage:24,power:12,warm:.2,cool:.6}].flatMap(p=>[2**-13,2**-14].map(dt=>({id:'LampElm',...p,dt,series:.1,heat:1,cooling:1})));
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
    if(p.posts!==2)throw Error('Native lamp geometry mismatch');
    const parse=x=>new DOMParser().parseFromString(x,'application/xml'),doc=parse(p.xml),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Missing native lamp XML');
    doc.documentElement.setAttribute('ts',String(c.dt));
    for(const [k,v] of Object.entries({te:300,np:c.power,nv:c.voltage,wa:c.warm,co:c.cool}))e.setAttribute(k,String(v));
    const label=(x,y,nm)=>'<ln x="'+[x,y,x+32,y].join(' ')+'" f="0" te="'+nm+'"/>';
    const parts=p.coordinates.map(({x,y},i)=>label(x,y,i?'REF':'LAMP'));
    parts.push('<ExtVoltage x="512 64 512 32" f="0" wf="1" maxv="0" nm="DRIVE"/>',label(512,64,'SRC'),'<r x="512 224 576 224" f="0" r="'+c.series+'"/>',label(512,224,'SRC'),label(576,224,'LAMP'),'<g x="960 400 960 416" f="0"/>',label(960,400,'REF'));
    await s.importCircuit(new XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const lamp=w.__app.elmList.find(x=>x.getClassName()===c.id),res=s.getElements().find(x=>x.getType()==='ResistorElm');
    if(!lamp||!res)throw Error('Native lamp import mismatch');
    const start=s.getTime(),state={rows:[],done:false,error:null,hotXML:null,hot:null,initial:{temperature:lamp.temp,power:lamp.getPower()},params:{voltage:lamp.nom_v,power:lamp.nom_pow,warm:lamp.warmTime,cool:lamp.coolTime}};w.__lamp=state;
    let last=start,heating=true;
    s.setExtVoltage('DRIVE',c.voltage);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const z={t:now-start,dt:s.getTimeStep(),source:s.getNodeVoltage('SRC'),voltage:s.getNodeVoltage('LAMP'),ref:s.getNodeVoltage('REF'),current:res.getCurrent(),lampCurrent:lamp.getCurrent(),power:lamp.getPower(),temperature:lamp.temp,resistance:lamp.resistance,heating};
      if(!Object.entries(z).filter(([k])=>k!=='heating').every(([,v])=>Number.isFinite(v)))throw Error('Nonfinite filament state');
      state.rows.push(z);
      if(heating&&z.t>=c.heat){state.hot=z;state.hotXML=s.exportCircuit();heating=false;s.setExtVoltage('DRIVE',0);}
      if(z.t>=c.heat+c.cooling)state.done=true;
      if(state.rows.length>40000)throw Error('Filament sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   // Wall-clock runtime scales with the number of accepted solver steps.
   // At 2^-14 s the fixture must capture twice as many samples as at 2^-13 s.
   // Retain every physical assertion and the fixed two-second simulation.
   const expectedSamples=Math.ceil((c.heat+c.cooling)/c.dt);
   const timeoutMs=Math.max(180000,30000+expectedSamples*8);
   try{await page.waitForFunction(()=>window.__lamp?.done,null,{timeout:timeoutMs});}
   catch(e){
    const progress=await page.evaluate(()=>{const q=window.__lamp;return q?{samples:q.rows.length,last:q.rows.at(-1),error:q.error}:null;}).catch(()=>null);
    throw Error('Lamp fixture wall-clock budget '+timeoutMs+' ms exhausted; expected '+expectedSamples+' samples; progress '+JSON.stringify(progress)+'; '+String(e.message??e));
   }
   const state=await page.evaluate(async()=>{
    const w=window,s=w.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;
    const q=w.__lamp;
    if(q.hotXML){await s.importCircuit(q.hotXML,false);const l=w.__app.elmList.find(x=>x.getClassName()==='LampElm');q.restored=l?{temperature:l.temp,voltage:l.nom_v,power:l.nom_pow,warm:l.warmTime,cool:l.coolTime}:null;}
    return q;
   });
   const a=state.rows,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   if(a.length<3||!state.hot||!state.restored)throw Error('Insufficient lamp samples: '+state.error);
   let maxR=0,maxT=0;
   for(let i=0;i<a.length;i++){
    const z=a[i],prev=i===0?state.initial:a[i-1];
    maxR=Math.max(maxR,Math.abs(z.resistance-filamentResistance(prev.temperature,c.voltage,c.power)));
    maxT=Math.max(maxT,Math.abs(z.temperature-filamentStep(prev.temperature,Math.max(0,prev.power),z.dt,c)));
   }
   const hot=state.hot,cold=a[0],last=a.at(-1),heat=a.filter(z=>z.heating),cool=a.filter(z=>!z.heating);
   const p=state.params,rt=state.restored;
   const checks={errors:!state.error&&errors.length===0,params:p.voltage===c.voltage&&p.power===c.power&&p.warm===c.warm&&p.cool===c.cool,
    coverage:a.length===Math.ceil((c.heat+c.cooling)/c.dt)&&near(last.t,c.heat+c.cooling,c.dt/2),timing:a.every((z,i)=>near(z.t,(i+1)*c.dt,1e-10)&&near(z.dt,c.dt,1e-12)),ground:a.every(z=>near(z.ref,0,1e-8)),
    electrical:a.every(z=>near(z.current,(z.source-z.voltage)/c.series,1e-7)&&near(z.lampCurrent,z.current,1e-7)&&near(z.lampCurrent,z.voltage/z.resistance,1e-7)&&near(z.power,z.voltage*z.lampCurrent,1e-7)),
    source:a.every(z=>near(z.source,z.heating?c.voltage:0,1e-8)),resistanceLaw:maxR<1e-7,thermalBalance:maxT<1e-7,
    inrush:cold.current>hot.current*3,heating:hot.temperature>1000&&hot.resistance>cold.resistance*3,
    cooling:cool.length>10&&cool.slice(1).every((z,i)=>z.temperature<=cool[i].temperature+1e-8)&&last.temperature<hot.temperature&&last.temperature>=300&&Math.abs(last.current)<1e-8,
    power:heat.every(z=>z.power>=0)&&cool.every(z=>Math.abs(z.power)<1e-8),
    roundtrip:near(rt.temperature,hot.temperature,1e-9)&&rt.voltage===c.voltage&&rt.power===c.power&&rt.warm===c.warm&&rt.cool===c.cool};
   rows.push({...c,checks,evidence:{samples:a.length,expectedSamples,timeoutMs,cold,hot,last,inrushRatio:cold.current/hot.current,maxResistanceResidualOhm:maxR,maxTemperatureResidualK:maxT,restored:rt},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-lamp-electrothermal.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
