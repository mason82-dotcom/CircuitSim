// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[
 ...[5,-.4].flatMap(supply=>[25e-6,50e-6].map(dt=>({id:'PolarCapacitorElm',supply,dt,C:10e-6,esr:2,R:100,reverseLimit:1}))),
 ...[5,-5].flatMap(supply=>[100,200].map(Rg=>({id:'GyratorElm',supply,Rg,load:300,R:100,dt:25e-6})))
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
    const p=await s.csConstructPreview(c.id),cap=c.id==='PolarCapacitorElm';
    if(p.posts!==(cap?2:4)||new Set(p.coordinates.map(q=>q.x+','+q.y)).size!==p.posts)throw Error('Native passive geometry mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Native passive XML missing');
    doc.documentElement.setAttribute('ts',String(c.dt));
    const attrs=cap?{c:c.C,iv:0,vd:0,sr:c.esr,mv:c.reverseLimit,f:2}:{r:c.Rg};
    for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const names=cap?['IN','REF']:['IN','OUT','REF','REF'];
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,names[i])));
    parts.push(add('R','512 64 512 32',0,'wf="0" maxv="'+c.supply+'"'),label(512,64,'SUP'),
      add('r','512 400 576 400',0,'r="'+c.R+'"'),label(512,400,'SUP'),label(576,400,'IN'),
      add('g','960 720 960 736',0,''),label(960,720,'REF'));
    if(!cap)parts.push(add('r','640 464 704 464',0,'r="'+c.load+'"'),label(640,464,'OUT'),label(704,464,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()===c.id),rs=es.filter(e=>e.getType()==='ResistorElm');
    if(!device||rs.length!==(cap?1:2))throw Error('Native passive import mismatch');
    const getSaved=()=>new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml').documentElement.querySelector(p.tag);
    const start=s.getTime(),state={samples:[],done:false,error:null,params:Object.fromEntries([...getSaved().attributes].map(a=>[a.name,a.value]))};w.__polarGyr=state;
    let last=start;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const v=n=>s.getNodeVoltage(n);
      const z={t:now-start,sup:v('SUP'),ref:v('REF'),input:v('IN'),out:cap?0:v('OUT'),i:rs[0].getCurrent(),load:cap?0:rs[1].getCurrent(),device:device.getCurrent(),dielectric:cap?device.getVoltage(0)-device.getVoltage(2):0};
      if(!Object.values(z).every(Number.isFinite))throw Error('Nonfinite passive sample');
      state.samples.push(z);
      if(z.t>=(cap?.008:.002))state.done=true;
      if(state.samples.length>2000)throw Error('Passive sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__polarGyr?.done,null,{timeout:45000});
   const state=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__polarGyr;});
   const a=state.samples,p=state.params,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   if(a.length<3)throw Error('Insufficient samples: '+state.error);
   const cap=c.id==='PolarCapacitorElm',checks={errors:errors.length===0&&!state.error,source:a.every(z=>near(z.sup,c.supply,1e-8)&&near(z.ref,0,1e-8)),branch:a.every(z=>near(z.i,(z.sup-z.input)/c.R,1e-8)&&near(z.device,z.i,1e-7)),samples:a.length>=Math.floor((cap?.008:.002)/c.dt)-2};
   let evidence;
   if(cap){
    let charge=0,esr=0,integral=0,sum=0;
    for(let i=1;i<a.length;i++){
     const x=a[i-1],z=a[i],dt=z.t-x.t;
     charge=Math.max(charge,Math.abs(z.i-c.C*(z.dielectric-x.dielectric)/dt));
     esr=Math.max(esr,Math.abs(z.input-z.dielectric-c.esr*z.i));
     sum+=z.i*dt;integral=Math.max(integral,Math.abs(sum-c.C*(z.dielectric-a[0].dielectric)));
    }
    const last=a.at(-1),first=a[0];
    Object.assign(checks,{params:Number(p.c)===c.C&&Number(p.sr)===c.esr&&Number(p.mv)===c.reverseLimit&&(Number(p.f)&2)===2,
     charge:charge<1e-7,esr:esr<1e-8,integral:integral<1e-10,settled:near(last.dielectric,c.supply,.005),excitation:Math.abs(last.dielectric-first.dielectric)>.2,reverseLimit:a.every(z=>z.input>=-c.reverseLimit)});
    evidence={samples:a.length,chargeResidualA:charge,esrResidualV:esr,integratedResidualC:integral,first,last};
   }else{
    // Ideal lossless two-port: i1=v2/Rg, i2=-v1/Rg.
    // A resistive load is transformed to Rg^2/Rload at port 1.
    const rin=c.Rg**2/c.load,vin=c.supply*rin/(c.R+rin),vout=vin*c.load/c.Rg;
    Object.assign(checks,{params:Number(p.r)===c.Rg,
     transfer:a.every(z=>near(z.input,vin,1e-6)&&near(z.out,vout,1e-6)&&near(z.load,z.out/c.load,1e-8)&&near(z.i,z.out/c.Rg,1e-8)&&near(z.load,z.input/c.Rg,1e-8)),
     power:a.every(z=>near(z.input*z.i,z.out*z.load,1e-8))});
    evidence={samples:a.length,expected:{rin,vin,vout},last:a.at(-1)};
   }
   rows.push({...c,checks,evidence,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-polar-gyrator-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
