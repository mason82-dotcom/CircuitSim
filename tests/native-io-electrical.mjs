// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[
 ...[false,true].flatMap(ternary=>Array.from({length:ternary?3:2},(_,position)=>({id:'LogicInputElm',ternary,position,attrs:{f:ternary?1:0,p:0,hi:3,lo:-1},expected:-1+position*(ternary?2:4)}))),
 ...[false,true].flatMap(pull=>[.5,2,4].map(supply=>({id:'LogicOutputElm',pull,supply,attrs:{f:pull?4:0,th:1.75},expected:supply*(pull?10/11:1)}))),
 ...[-3,0,4].map(expected=>({id:'ExtVoltageElm',attrs:{wf:1,nm:'CS_TEST_EXT',ir:0},expected})),
 ...[0,25,75,100].map(slider=>({id:'VarRailElm',slider,expected:-2+8*slider/100,attrs:{wf:7,bias:-2,maxv:6,fr:-2+8*slider/100,st:'CS_TEST_SLIDER',ir:0}}))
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
    const p=await s.csConstructPreview(c.id),input=c.id==='LogicInputElm',output=c.id==='LogicOutputElm',ext=c.id==='ExtVoltageElm';
    if(p.posts!==1||!Number.isInteger(p.coordinates[0]?.x)||!Number.isInteger(p.coordinates[0]?.y))throw Error('Native IO geometry mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Native IO XML missing');
    for(const [k,v] of Object.entries(c.attrs))e.setAttribute(k,String(v));
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const {x,y}=p.coordinates[0];parts.push(label(x,y,'DUT'));
    if(output){
     parts.push(add('R','512 64 512 32',0,'wf="0" maxv="'+c.supply+'"'),label(512,64,'SUP'),add('r','512 400 576 400',0,'r="100000"'),label(512,400,'SUP'),label(576,400,'DUT'));
    }else{
     parts.push(add('r','512 400 576 400',0,'r="1000"'),label(512,400,'DUT'),label(576,400,'REF'));
    }
    parts.push(add('g','960 400 960 416',0,''),label(960,400,'REF'));
    // Keep an explicit reference for the source-only output fixture.
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()===c.id),res=es.find(e=>e.getType()==='ResistorElm');
    if(!device||!res)throw Error('Native IO import mismatch');
    if(input){if(typeof device.setPosition!=='function')throw Error('Logic input API missing');device.setPosition(c.position);}
    if(ext)s.setExtVoltage('CS_TEST_EXT',c.expected);
    const start=s.getTime();w.__io=null;
    s.ontimestep=()=>{
     if(w.__io||s.getTime()-start<.002)return;
     const v=n=>s.getNodeVoltage(n);
     const saved=new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml').documentElement.querySelector(p.tag);
     w.__io={voltage:v('DUT'),ref:v('REF'),supply:output?v('SUP'):null,current:res.getCurrent(),deviceVoltage:device.getVoltageDiff(),info:device.getInfo(),params:Object.fromEntries([...saved.attributes].map(a=>[a.name,a.value]))};
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__io!==null,null,{timeout:30000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__io;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t,output=c.id==='LogicOutputElm',expectedA=output?(c.supply-c.expected)/100000:c.expected/1000;
   const checks={ground:near(v.ref,0,1e-8),voltage:near(v.voltage,c.expected,1e-5)&&near(v.deviceVoltage,c.expected,1e-5),current:near(v.current,expectedA,1e-9),ohm:near(v.current,output?(v.supply-v.voltage)/100000:(v.voltage-v.ref)/1000,1e-9),errors:errors.length===0};
   const a=v.params;
   if(c.id==='LogicInputElm')checks.params=Number(a.p??0)===c.position&&Number(a.hi)===3&&Number(a.lo)===-1&&(Number(a.f??0)&1)===(c.ternary?1:0);
   if(output){checks.params=Number(a.th)===1.75&&(Number(a.f??0)&4)===(c.pull?4:0);checks.display=v.info.includes(c.expected<1.75?'low':'high');checks.supply=near(v.supply,c.supply,1e-8);}
   if(c.id==='ExtVoltageElm')checks.params=a.nm==='CS_TEST_EXT'&&Number(a.wf)===1;
   if(c.id==='VarRailElm')checks.params=a.st==='CS_TEST_SLIDER'&&Number(a.wf)===7&&Number(a.bias)===-2&&Number(a.maxv)===6&&near(Number(a.fr),c.expected,1e-8);
   rows.push({...c,expectedA,actual:v,checks,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-io-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
