// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {protectionHeatStep,constantTripTime} from '../web/native-protection-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[-1,0,1,2].flatMap(overload=>[50e-6,100e-6].map(dt=>({overload,dt,i2t:.004,Ron:.2,Roff:1e9,Rload:10,supply:[0,1,2].map(i=>i===overload?(i===1?-5:5):.1),auxSupply:3,auxLoad:1000,auxRon:.05,auxRoff:1e6})));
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
    const motor=await s.csConstructPreview('MotorProtectionSwitchElm'),contact=await s.csConstructPreview('RelayContactElm');
    if(motor.posts!==6||contact.posts!==2||new Set(motor.coordinates.map(p=>p.x+','+p.y)).size!==6)throw Error('Native protection geometry mismatch');
    const parse=x=>new w.DOMParser().parseFromString(x,'application/xml'),doc=parse(motor.xml),e=doc.documentElement.querySelector(motor.tag),template=parse(contact.xml).documentElement.querySelector(contact.tag);
    if(!e||!template)throw Error('Missing native protection elements');
    doc.documentElement.setAttribute('ts',String(c.dt));
    for(const [k,v] of Object.entries({re:c.Ron,i2:c.i2t,bl:false,la:'Q1'}))e.setAttribute(k,String(v));
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const rail=(x,y,nm,v)=>parts.push(add('R',x+' '+y+' '+x+' '+(y-32),0,'wf="0" maxv="'+v+'"'),label(x,y,nm));
    const resistor=(x,y,n1,n2,r)=>parts.push(add('r',x+' '+y+' '+(x+64)+' '+y,0,'r="'+r+'"'),label(x,y,n1),label(x+64,y,n2));
    motor.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,(i%2?'OUT':'IN')+Math.floor(i/2))));
    for(let i=0;i<3;i++){rail(512+i*144,64,'IN'+i,c.supply[i]);resistor(512+i*144,400,'OUT'+i,'REF',c.Rload);}
    rail(1088,64,'AUX',c.auxSupply);
    for(let i=0;i<3;i++){
     const y=512+i*80,x=512,ce=doc.importNode(template,true),nc=i===1;
     for(const [k,v] of Object.entries({x:x+' '+y+' '+(x+64)+' '+y,lb:i===2?'Q2':'Q1',ron:c.auxRon,roff:c.auxRoff,f:nc?6:4,ip:nc?0:1}))ce.setAttribute(k,String(v));
     doc.documentElement.appendChild(ce);parts.push(label(x,y,'AUX'),label(x+64,y,'A'+i));resistor(800,y,'A'+i,'REF',c.auxLoad);
    }
    parts.push(add('g','1200 800 1200 816',0,''),label(1200,800,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(x=>x.getType()==='MotorProtectionSwitchElm'),contacts=es.filter(x=>x.getType()==='RelayContactElm'),rs=es.filter(x=>x.getType()==='ResistorElm');
    if(!device||contacts.length!==3||rs.length!==6)throw Error('Native protection fixture import mismatch');
    const snapshot=()=>{const d=parse(s.exportCircuit()).documentElement,m=d.querySelector(motor.tag);return {motor:Object.fromEntries([...m.attributes].map(a=>[a.name,a.value])),contacts:[...d.querySelectorAll(contact.tag)].map(x=>Object.fromEntries([...x.attributes].map(a=>[a.name,a.value])))};};
    const start=s.getTime(),state={samples:[],done:false,error:null,initial:snapshot(),final:null};w.__protection=state;let last=start;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const v=n=>s.getNodeVoltage(n),z={t:now-start,ref:v('REF'),input:[0,1,2].map(i=>v('IN'+i)),out:[0,1,2].map(i=>v('OUT'+i)),aux:[0,1,2].map(i=>v('A'+i)),current:rs.slice(0,3).map(r=>r.getCurrent()),auxCurrent:rs.slice(3).map(r=>r.getCurrent()),dt:s.getTimeStep()};
      if(![z.t,z.ref,z.dt,...z.input,...z.out,...z.aux,...z.current,...z.auxCurrent].every(Number.isFinite))throw Error('Nonfinite protection sample');
      state.samples.push(z);
      if(z.t>=.035){state.final=snapshot();state.done=true;}
      if(state.samples.length>2000)throw Error('Protection sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__protection?.done,null,{timeout:60000});
   const state=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__protection;});
   const a=state.samples,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t,closed=c.supply.map(x=>x*c.Rload/(c.Rload+c.Ron)),open=c.supply.map(x=>x*c.Rload/(c.Rload+c.Roff));
   if(a.length<3||!state.final)throw Error('Insufficient protection samples: '+state.error);
   const trip=c.overload<0?null:a.find(z=>Math.abs(z.out[c.overload])<.001);
   const expected=c.overload<0?null:constantTripTime(c.supply[c.overload]/(c.Rload+c.Ron),c.i2t);
   let heat=[0,0,0],predicted=null;
   for(let j=1;j<a.length;j++){
    const prev=a[j-1],z=a[j],dt=z.t-prev.t;
    heat=heat.map((h,i)=>protectionHeatStep(h,prev.current[i],dt,c.i2t));
    if(predicted===null&&heat.some(h=>h>c.i2t))predicted=z.t;
   }
   const pre=a.filter(z=>z.t>5*c.dt&&(trip===null||z.t<trip.t-5*c.dt)),post=trip?a.filter(z=>z.t>trip.t+5*c.dt):[];
   // Native MotorProtectionSwitchElm drives its linked NO contact closed on trip.
   // The NC contact inverts that position; an unrelated label stays open.
   const contactVoltage=closed=>c.auxSupply*c.auxLoad/(c.auxLoad+(closed?c.auxRon:c.auxRoff));
   const auxMatch=(arr,on)=>arr.length>0&&arr.every(z=>z.aux.every((x,i)=>near(x,contactVoltage(i===2?false:i===0?on:!on),1e-5)));
   const common={errors:errors.length===0&&!state.error,samples:a.length>=Math.floor(.035/c.dt)-2,ground:a.every(z=>near(z.ref,0,1e-8)),branch:a.every(z=>z.current.every((x,i)=>near(x,z.out[i]/c.Rload,1e-8))&&z.auxCurrent.every((x,i)=>near(x,z.aux[i]/c.auxLoad,1e-8)))};
   const m=state.final.motor,aux=state.final.contacts;
   const motorChecks={...common,parameters:Number(m.re)===c.Ron&&Number(m.i2)===c.i2t&&m.la==='Q1',initial:pre.length>10&&pre.every(z=>z.out.every((x,i)=>near(x,closed[i],1e-5))),timing:c.overload<0?predicted===null:!!trip&&predicted!==null&&near(trip.t,expected,4*c.dt)&&near(trip.t,predicted,4*c.dt),allPoles:c.overload<0?trip===null&&a.slice(5).every(z=>z.out.every((x,i)=>near(x,closed[i],1e-5))):post.length>10&&post.every(z=>z.out.every((x,i)=>near(x,open[i],1e-6))),state:c.overload<0?m.bl!=='true':m.bl==='true'};
   const contactChecks={...common,parameters:aux.length===3&&aux.every((x,i)=>x.lb===(i===2?'Q2':'Q1')&&Number(x.ron)===c.auxRon&&Number(x.roff)===c.auxRoff&&(Number(x.f??0)&2)===(i===1?2:0)),initial:auxMatch(pre,false),final:c.overload<0?auxMatch(a.slice(5),false):auxMatch(post,true),state:aux.every((x,i)=>Number(x.ip??0)===(i===2?1:i===0?(c.overload<0?1:0):(c.overload<0?0:1)))};
   for(const [id,checks] of [['MotorProtectionSwitchElm',motorChecks],['RelayContactElm',contactChecks]])rows.push({id,...c,checks,evidence:{samples:a.length,expectedTrip:expected,integratedTrip:predicted,observedTrip:trip?.t??null,final:state.final,last:a.at(-1)},pass:Object.values(checks).every(Boolean)});
  }catch(e){for(const id of ['MotorProtectionSwitchElm','RelayContactElm'])rows.push({id,...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.slice(-2)));
 }
}finally{
 const pass=rows.length===2*cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-motor-protection.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
