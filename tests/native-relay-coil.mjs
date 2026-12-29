// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {coilCurrentBE,relayStep} from '../web/native-relay-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[0,1,2,3].flatMap(type=>[100e-6,200e-6].map(dt=>({id:'RelayCoilElm',type,dt,L:.02,R:20,on:.08,off:.035,delay:.004,drive:5,aux:3,load:1000,ron:.05,roff:1e6})));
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
    const p=await s.csConstructPreview(c.id),src=await s.csConstructPreview('ExtVoltageElm'),contact=await s.csConstructPreview('RelayContactElm');
    if(p.posts!==2||src.posts!==1||contact.posts!==2)throw Error('Native relay geometry mismatch');
    const parse=x=>new w.DOMParser().parseFromString(x,'application/xml'),doc=parse(p.xml),e=doc.documentElement.querySelector(p.tag),se=parse(src.xml).documentElement.querySelector(src.tag),ce=parse(contact.xml).documentElement.querySelector(contact.tag);
    if(!e||!se||!ce)throw Error('Native relay fixture XML missing');
    doc.documentElement.setAttribute('ts',String(c.dt));
    for(const [k,v] of Object.entries({lb:'K1',in:c.L,oc:c.on,ofc:c.off,cr:c.R,swt:c.delay,tp:c.type,ci:0,st:0,sp:0}))e.setAttribute(k,String(v));
    for(const [k,v] of Object.entries({x:'512 64 512 32',nm:'COIL_STEP',wf:1,ir:0}))se.setAttribute(k,String(v));
    doc.documentElement.appendChild(doc.importNode(se,true));
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,['DRIVE','REF'][i])));
    parts.push(label(512,64,'DRIVE'),add('R','768 64 768 32',0,'wf="0" maxv="'+c.aux+'"'),label(768,64,'AUX'),add('g','960 720 960 736',0,''),label(960,720,'REF'));
    for(let i=0;i<2;i++){
     const y=400+i*80,k=doc.importNode(ce,true);
     for(const [name,v] of Object.entries({x:'512 '+y+' 576 '+y,lb:'K1',ron:c.ron,roff:c.roff,f:i===0?4:6,ip:i===0?1:0}))k.setAttribute(name,String(v));
     doc.documentElement.appendChild(k);parts.push(label(512,y,'AUX'),label(576,y,'OUT'+i),add('r','640 '+y+' 704 '+y,0,'r="'+c.load+'"'),label(640,y,'OUT'+i),label(704,y,'REF'));
    }
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),coil=es.find(x=>x.getType()===c.id),contacts=es.filter(x=>x.getType()==='RelayContactElm'),rs=es.filter(x=>x.getType()==='ResistorElm');
    if(!coil||contacts.length!==2||rs.length!==2)throw Error('Native relay import mismatch');
    const snap=()=>{const d=parse(s.exportCircuit()).documentElement,co=d.querySelector(p.tag);return {coil:Object.fromEntries([...co.attributes].map(a=>[a.name,a.value])),contacts:[...d.querySelectorAll(contact.tag)].map(x=>Object.fromEntries([...x.attributes].map(a=>[a.name,a.value])))};};
    s.setExtVoltage('COIL_STEP',0);
    const start=s.getTime(),state={samples:[],done:false,error:null,params:snap(),phase:0,final:null};w.__relayCoil=state;let last=start;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const t=now-start,v=n=>s.getNodeVoltage(n),a=snap(),z={t,drive:v('DRIVE'),ref:v('REF'),i:coil.getCurrent(),coilV:coil.getVoltageDiff(),out:[v('OUT0'),v('OUT1')],branch:rs.map(x=>x.getCurrent()),position:Number(a.coil.sp??0),state:Number(a.coil.st??0),currentState:Number(a.coil.ci??0),contactPosition:a.contacts.map(x=>Number(x.ip??0)),dt:s.getTimeStep()};
      if(![t,z.drive,z.ref,z.i,z.coilV,z.position,z.state,z.currentState,z.dt,...z.out,...z.branch,...z.contactPosition].every(Number.isFinite))throw Error('Nonfinite relay sample');
      state.samples.push(z);
      const schedule=[[.005,c.drive],[.025,0],[.045,-c.drive],[.065,0]];
      if(state.phase<schedule.length&&t>=schedule[state.phase][0]){s.setExtVoltage('COIL_STEP',schedule[state.phase][1]);state.phase++;}
      if(t>=.085){state.final=a;state.done=true;}if(state.samples.length>1500)throw Error('Relay sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__relayCoil?.done,null,{timeout:60000});
   const state=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__relayCoil;});
   const a=state.samples,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   if(a.length<3||!state.final)throw Error('Insufficient relay samples: '+state.error);
   let ref={avg:0,state:0,position:0,transition:0},maxRL=0,maxKcl=0,maxStateCurrent=0;
   const predicted=[],actual=[];
   for(let j=0;j<a.length;j++){
    const z=a[j];maxStateCurrent=Math.max(maxStateCurrent,Math.abs(z.currentState-z.i));
    maxKcl=Math.max(maxKcl,...z.branch.map((x,i)=>Math.abs(x-z.out[i]/c.load)));
    if(j===0)continue;
    const prev=a[j-1],dt=z.t-prev.t;
    maxRL=Math.max(maxRL,Math.abs(z.i-coilCurrentBE(prev.i,z.drive,c.L,c.R,dt)));
    const next=relayStep(ref,{current:prev.i,time:prev.t,dt,on:c.on,off:c.off,delay:c.delay,type:c.type});
    if(next.position!==ref.position)predicted.push({t:z.t,p:next.position});
    if(z.position!==prev.position)actual.push({t:z.t,p:z.position});
    ref=next;
   }
   const window=(lo,hi)=>a.filter(z=>z.t>=lo&&z.t<=hi),stable=(lo,hi,pos)=>{const arr=window(lo,hi);return arr.length>4&&arr.every(z=>z.position===pos&&z.contactPosition[0]===1-pos&&z.contactPosition[1]===pos&&z.out.every((x,i)=>near(x,c.aux*c.load/(c.load+((i===0?pos:1-pos)?c.ron:c.roff)),1e-5)));};
   const p=state.params.coil,checks={errors:errors.length===0&&!state.error,coverage:a.length>=Math.floor(.085/c.dt)-2,parameters:p.lb==='K1'&&Number(p.in)===c.L&&Number(p.cr)===c.R&&Number(p.oc)===c.on&&Number(p.ofc)===c.off&&Number(p.swt)===c.delay&&Number(p.tp??0)===c.type,ground:a.every(z=>near(z.ref,0,1e-8)&&near(z.coilV,z.drive,1e-8)),rl:maxRL<1e-7,kcl:maxKcl<1e-8,stateCurrent:maxStateCurrent<1e-12,positive:window(.018,.023).every(z=>z.i>.2),negative:window(.058,.063).every(z=>z.i<-.2),initial:stable(.001,.004,0),firstOn:stable(.018,.023,1),firstOff:stable(.039,.043,c.type===3?1:0),secondOn:stable(.058,.063,c.type===3?0:1),secondOff:stable(.079,.083,0),transitions:actual.length===predicted.length&&actual.length===(c.type===3?2:4)&&actual.every((x,i)=>x.p===predicted[i].p&&near(x.t,predicted[i].t,4*c.dt))};
   rows.push({...c,checks,evidence:{samples:a.length,maxRL,maxKcl,maxStateCurrent,predicted,actual,final:state.final},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-relay-coil.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
