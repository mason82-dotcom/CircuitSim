// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {windingMatrix,fluxResidual} from '../web/native-custom-transformer-reference.mjs';
import {fitFundamental,phasorRatio} from '../web/native-magnetic-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[[1,1,1],[1,-.5,2]].flatMap(turns=>[true,false].flatMap(be=>[25e-6,50e-6].map(dt=>({id:'CustomTransformerElm',turns,be,dt,L:.1,k:.98,frequency:200,resistors:[20,100,150],description:turns[0]+','+turns[1]+':'+turns[2]}))));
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
    if(p.posts!==6||new Set(p.coordinates.map(q=>q.x+','+q.y)).size!==6)throw Error('Native six-terminal transformer geometry mismatch');
    const parse=x=>new w.DOMParser().parseFromString(x,'application/xml'),doc=parse(p.xml),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Missing native transformer XML');
    doc.documentElement.setAttribute('ts',String(c.dt));
    for(const [k,v] of Object.entries({in:c.L,cc:c.k,ds:c.description,nc:3,ci:'0 0 0',f:c.be?2:0}))e.setAttribute(k,String(v));
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,['W0','REF','W1','REF','W2','REF'][i])));
    parts.push(add('R','512 64 512 32',0,'wf="1" fr="'+c.frequency+'" maxv="2"'),label(512,64,'DRIVE'),
      add('r','512 400 576 400',0,'r="'+c.resistors[0]+'"'),label(512,400,'DRIVE'),label(576,400,'W0'),
      add('g','960 720 960 736',0,''),label(960,720,'REF'));
    for(let i=1;i<3;i++){const y=400+i*64;parts.push(add('r','640 '+y+' 704 '+y,0,'r="'+c.resistors[i]+'"'),label(640,y,'W'+i),label(704,y,'REF'));}
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()===c.id),rs=es.filter(e=>e.getType()==='ResistorElm');
    if(!device||device.getPostCount()!==6||rs.length!==3)throw Error('Native custom transformer import mismatch');
    const saved=()=>parse(s.exportCircuit()).documentElement.querySelector(p.tag);
    const start=s.getTime(),state={samples:[],done:false,error:null,params:Object.fromEntries([...saved().attributes].map(a=>[a.name,a.value])),snapshot:null};w.__customTransformer=state;
    let last=start;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const v=n=>s.getNodeVoltage(n),ci=saved().getAttribute('ci');
      if(!ci)throw Error('Missing native winding current state');
      const z={t:now-start,drive:v('DRIVE'),ref:v('REF'),v:[0,1,2].map(i=>device.getVoltage(2*i)-device.getVoltage(2*i+1)),nodes:[0,1,2].map(i=>v('W'+i)),i:ci.trim().split(/\s+/).map(Number),branch:rs.map(r=>r.getCurrent())};
      if(z.i.length!==3||![z.t,z.drive,z.ref,...z.v,...z.nodes,...z.i,...z.branch].every(Number.isFinite))throw Error('Nonfinite winding sample');
      state.samples.push(z);
      if(z.t>=.025){state.snapshot=s.exportCircuit();state.done=true;}
      if(state.samples.length>2000)throw Error('Transformer sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__customTransformer?.done,null,{timeout:60000});
   const state=await frame.evaluate(async f=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;
    const state=w.__customTransformer;
    if(state.snapshot){const read=xml=>new w.DOMParser().parseFromString(xml,'application/xml').querySelector('[ds][ci]')?.getAttribute('ci')??null;
     const before=read(state.snapshot);await s.importCircuit(state.snapshot,false);state.roundtrip={before,after:read(s.exportCircuit())};}
    return state;
   });
   const a=state.samples,p=state.params,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t,m=windingMatrix(c.turns,c.L,c.k);
   if(a.length<3)throw Error('Insufficient transformer samples: '+state.error);
   let maxFlux=0,maxKcl=0,maxOhm=0,maxPins=0;
   for(let j=0;j<a.length;j++){
    const z=a[j];
    maxKcl=Math.max(maxKcl,...z.i.map((x,i)=>Math.abs(x-(i===0?z.branch[i]:-z.branch[i]))));
    maxOhm=Math.max(maxOhm,...z.branch.map((x,i)=>Math.abs(x-(i===0?(z.drive-z.nodes[0]):z.nodes[i])/c.resistors[i])));
    maxPins=Math.max(maxPins,...z.v.map((x,i)=>Math.abs(x-z.nodes[i]+z.ref)));
    if(j>0){const prev=a[j-1],dt=z.t-prev.t;if(dt<=0||dt>c.dt*1.001)throw Error('Unexpected winding timestep');maxFlux=Math.max(maxFlux,...fluxResidual(m,prev,z,dt,c.be).map(Math.abs));}
   }
   const b=a.filter(z=>z.t>=.015).map(z=>[z.t,...z.v]),input=fitFundamental(b,c.frequency,1);
   const transfer=[2,3].map(i=>phasorRatio(input,fitFundamental(b,c.frequency,i)));
   const rt=state.roundtrip,checks={errors:errors.length===0&&!state.error,coverage:a.length>=Math.floor(.025/c.dt)-2,ground:a.every(z=>near(z.ref,0,1e-8)),params:Number(p.in)===c.L&&Number(p.cc)===c.k&&p.ds===c.description&&Number(p.nc)===3&&(Number(p.f??0)&2)===(c.be?2:0),flux:maxFlux<1e-8,kcl:maxKcl<1e-7,ohm:maxOhm<1e-8,pins:maxPins<1e-8,excitation:input.amplitude>.2&&transfer.every((x,i)=>Math.sign(x.real)===Math.sign(c.turns[i+1])&&Math.abs(x.real)>.1),roundtrip:!!rt&&rt.before!==null&&rt.before===rt.after};
   rows.push({...c,checks,evidence:{samples:a.length,matrix:m,maxFluxVs:maxFlux,maxKclA:maxKcl,maxOhmA:maxOhm,maxPinsV:maxPins,transfer,roundtrip:rt},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-custom-transformer.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
