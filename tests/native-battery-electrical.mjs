// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {interpolateOCV,batteryStep} from '../web/native-battery-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const params={r0:.5,r1:2,c1:.01,capacityAh:.0001,initial:.5,load:10};
const table=[[0,3],[.5,3.6],[1,4.2]];
const cases=[0,5].flatMap(bias=>[100e-6,50e-6].map(dt=>({id:'BatteryElm',bias,dt})));
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csConstructPreview==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,{c,params,table})=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);
    const p=await s.csConstructPreview(c.id);
    if(p.posts!==2||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native battery geometry mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Native battery XML missing');
    doc.documentElement.setAttribute('ts',String(c.dt));
    for(const [k,v] of Object.entries({r0:params.r0,r1:params.r1,c1:params.c1,cap:params.capacityAh,isoc:params.initial,soc:params.initial,bt:-1}))e.setAttribute(k,String(v));
    e.textContent=table.map(([x,v])=>100*x+'='+v).join('\n')+'\n';
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,['REF','OUT'][i])));
    parts.push(add('R','512 64 512 32',0,'wf="0" maxv="'+c.bias+'"'),label(512,64,'BIAS'),
      add('r','512 400 576 400',0,'r="'+params.load+'"'),label(512,400,'OUT'),label(576,400,'BIAS'),
      add('g','960 400 960 416',0,''),label(960,400,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()===c.id),res=es.find(e=>e.getType()==='ResistorElm');
    if(!device||!res)throw Error('Native battery import mismatch');
    const parse=()=>new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml').documentElement.querySelector(p.tag);
    const initial=parse(),start=s.getTime(),state={samples:[],done:false,error:null,params:Object.fromEntries([...initial.attributes].map(a=>[a.name,a.value])),table:initial.textContent,roundtrip:null,snapshot:null};w.__battery=state;
    let last=start;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const saved=parse(),v=n=>s.getNodeVoltage(n);
      if(!saved.hasAttribute('soc'))throw Error('Battery SOC state unavailable');
      const z={t:now-start,soc:Number(saved.getAttribute('soc')),out:v('OUT'),ref:v('REF'),bias:v('BIAS'),current:res.getCurrent(),batteryCurrent:device.getCurrent(),ocv:device.getVoltage(2)-v('REF'),polarization:device.getVoltage(3)-v('OUT')};
      if(!Object.values(z).every(Number.isFinite))throw Error('Nonfinite battery sample');
      state.samples.push(z);
      if(z.t>=.03){state.snapshot=s.exportCircuit();state.done=true;}
      if(state.samples.length>2000)throw Error('Battery sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },{c,params,table});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__battery?.done,null,{timeout:60000});
   const state=await frame.evaluate(async f=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;
    const state=w.__battery,xml=state.snapshot,read=x=>new w.DOMParser().parseFromString(x,'application/xml').querySelector('[soc]')?.getAttribute('soc')??null;
    if(xml){const before=read(xml);await s.importCircuit(xml,false);state.roundtrip={before,after:read(s.exportCircuit())};}return state;
   });
   const a=state.samples,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   if(a.length<3)throw Error('Insufficient battery samples: '+state.error);
   let socResidual=0,rcResidual=0,ocvResidual=0,terminalResidual=0,branchResidual=0;
   for(let i=0;i<a.length;i++){
    const z=a[i];
    terminalResidual=Math.max(terminalResidual,Math.abs(z.out-(z.ocv-params.r0*z.current-z.polarization)));
    branchResidual=Math.max(branchResidual,Math.abs(z.current-z.batteryCurrent),Math.abs(z.current-(z.out-z.bias)/params.load));
    if(i===0)continue;
    const prev=a[i-1],dt=z.t-prev.t,expected=batteryStep(prev,{current:z.current,dt,capacityAh:params.capacityAh,r1:params.r1,c1:params.c1});
    socResidual=Math.max(socResidual,Math.abs(z.soc-expected.soc));
    rcResidual=Math.max(rcResidual,Math.abs(z.polarization-expected.polarization));
    ocvResidual=Math.max(ocvResidual,Math.abs(z.ocv-interpolateOCV(table,prev.soc)));
   }
   const first=a[0],last=a.at(-1),p=state.params,rt=state.roundtrip;
   const checks={errors:errors.length===0&&!state.error,samples:a.length>=Math.floor(.03/c.dt)-2,ground:a.every(z=>near(z.ref,0,1e-8)&&near(z.bias,c.bias,1e-8)),
    params:Number(p.r0)===params.r0&&Number(p.r1)===params.r1&&Number(p.c1)===params.c1&&Number(p.cap)===params.capacityAh&&Number(p.bt)===-1&&Number(p.isoc)===params.initial,
    table:state.table.trim()===table.map(([x,v])=>100*x+'='+v).join('\n'),soc:socResidual<1e-8,polarization:rcResidual<1e-5,ocv:ocvResidual<1e-5,terminal:terminalResidual<1e-7,branch:branchResidual<1e-7,
    direction:a.every(z=>c.bias===0?z.current>0:z.current<0)&&(c.bias===0?last.soc<first.soc:last.soc>first.soc),roundtrip:!!rt&&rt.before!==null&&rt.after!==null&&near(Number(rt.before),last.soc,1e-8)&&near(Number(rt.before),Number(rt.after),1e-12)};
   rows.push({...c,checks,evidence:{samples:a.length,first,last,socResidual,rcResidual,ocvResidual,terminalResidual,branchResidual,roundtrip:rt},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-battery-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
