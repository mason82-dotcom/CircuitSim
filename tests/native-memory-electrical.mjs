// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const bits=n=>[3,2,1,0].map(b=>(n>>b)&1);
const pattern=Array.from({length:16},(_,i)=>(i*5+3)%16);
const ram=[],rom=[];
const phase=(addr,we,oe,drive,value,desc)=>({addr,we,oe,drive,value,desc});
for(let i=0;i<16;i++){
 ram.push(phase(i,1,1,pattern[i],null,'setup '+i),phase(i,0,1,pattern[i],null,'write '+i),phase(i,1,1,pattern[i],null,'end write '+i));
}
for(let i=15;i>=0;i--)ram.push(phase(i,1,0,null,pattern[i],'read '+i));
ram.push(phase(7,1,1,0,null,'output disabled low'),phase(7,1,1,15,null,'output disabled high'),phase(7,1,0,null,pattern[7],'original data preserved'));
ram.push(phase(7,1,1,12,null,'overwrite setup'),phase(7,0,1,12,null,'overwrite'),phase(7,1,1,12,null,'end overwrite'),phase(7,1,0,null,12,'read overwrite'),phase(8,1,0,null,pattern[8],'adjacent address preserved'));
for(let i=0;i<16;i++)rom.push(phase(i,1,0,null,pattern[i],'read ROM '+i));
rom.push(phase(5,1,1,0,null,'output disabled low'),phase(5,1,1,15,null,'output disabled high'),phase(5,1,0,null,pattern[5],'read restored'));
const cases=[{id:'SRAMElm',phases:ram},{id:'ROMElm',phases:rom}];
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csConstructPreview==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,{c,pattern})=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);
    const p=await s.csConstructPreview(c.id),ram=c.id==='SRAMElm';
    const names=[...(ram?['WE']:[]),'OE','A0','A1','A2','A3','D0','D1','D2','D3'];
    if(p.posts!==names.length||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native default memory pin geometry mismatch');
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,names[i])));
    const control=names.filter(n=>!n.startsWith('D'));
    [...control,'DRV0','DRV1','DRV2','DRV3'].forEach((n,i)=>{
      const x=640+i*112;
      parts.push(add('ExtVoltage',x+' 64 '+x+' 32',0,'wf="1" maxv="0" nm="'+n+'"'),label(x,64,n));
    });
    for(let i=0;i<4;i++){const x=640+i*112;parts.push(add('r',x+' 224 '+(x+64)+' 224',0,'r="1000"'),label(x,224,'DRV'+i),label(x+64,224,'D'+i));}
    parts.push(add('g','544 400 544 416',0,''),label(544,400,'REF'));
    await s.importCircuit(p.xml.replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()===c.id),res=es.filter(e=>e.getType()==='ResistorElm');
    if(!device||res.length!==4||device.getAddressBits()!==4||device.getDataBits()!==4)throw Error('Native memory import mismatch');
    if(!ram)device.loadContents(pattern);
    const bits=n=>[3,2,1,0].map(b=>(n>>b)&1);
    let index=0,start=s.getTime(),last=start;
    const state={rows:[],done:false,error:null,contents:null,roundtrip:null};w.__memory=state;
    const drive=i=>{
      const q=c.phases[i];if(ram)s.setExtVoltage('WE',5*q.we);s.setExtVoltage('OE',5*q.oe);
      bits(q.addr).forEach((b,j)=>s.setExtVoltage('A'+j,5*b));
      (q.drive===null?Array(4).fill(2.5):bits(q.drive).map(b=>5*b)).forEach((v,j)=>s.setExtVoltage('DRV'+j,v));
    };
    drive(0);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime();if(t<=last)return;last=t;if(t-start<.0002)return;
      const v=n=>s.getNodeVoltage(n);
      state.rows.push({index,time:t,ref:v('REF'),we:ram?v('WE'):5,oe:v('OE'),address:Array.from({length:4},(_,j)=>v('A'+j)),drive:Array.from({length:4},(_,j)=>v('DRV'+j)),data:Array.from({length:4},(_,j)=>v('D'+j)),current:res.map(r=>r.getCurrent()),value:device.getValue(c.phases[index].addr)});
      index++;if(index===c.phases.length){state.contents=Array.from({length:16},(_,j)=>device.getValue(j));state.done=true;return;}start=t;drive(index);
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },{c,pattern});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__memory?.done,null,{timeout:90000});
   const v=await frame.evaluate(async(f,c)=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;
    const state=w.__memory;
    // Use the original save/restore path, including memory state.
    if(!state.error){const xml=s.exportCircuit();await s.importCircuit(xml,false);const e=s.getElements().find(e=>e.getType()===c.id);state.roundtrip=e?Array.from({length:16},(_,i)=>e.getValue(i)):null;}
    return state;
   },c);
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   for(const a of v.rows){
    const p=c.phases[a.index],enabled=p.oe===0&&p.we===1;
    const drv=p.drive===null?Array(4).fill(2.5):bits(p.drive).map(b=>b*5);
    const expected=enabled?bits(p.value).map((b,j)=>(b*5*1000+drv[j])/1001):drv.map(x=>x*1e8/(1e8+1000));
    const checks={ground:near(a.ref,0,.001),control:near(a.we,5*p.we,.001)&&near(a.oe,5*p.oe,.001),address:a.address.every((x,j)=>near(x,bits(p.addr)[j]*5,.001)),
      driver:a.drive.every((x,j)=>near(x,drv[j],.001)),data:a.data.every((x,j)=>near(x,expected[j],.001)),current:a.current.every((x,j)=>near(x,(drv[j]-expected[j])/1000,1e-8)),
      value:enabled?a.value===p.value:p.we===0?a.value===p.drive:true};
    rows.push({id:c.id,phase:p.desc,expected,actual:a,checks,pass:Object.values(checks).every(Boolean)&&!v.error&&errors.length===0});
   }
   const expectedContents=[...pattern];if(c.id==='SRAMElm')expectedContents[7]=12;
   const persistence=JSON.stringify(v.contents)===JSON.stringify(expectedContents)&&JSON.stringify(v.roundtrip)===JSON.stringify(expectedContents);
   rows.push({id:c.id,phase:'memory state XML roundtrip',expected:expectedContents,actual:v.roundtrip,pass:persistence&&!v.error&&errors.length===0});
   if(v.error||v.rows.length!==c.phases.length||errors.length)rows.push({id:c.id,pass:false,error:v.error??'Incomplete phases or browser errors',errors});
  }catch(e){rows.push({id:c.id,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify({id:c.id,expected:c.phases.length+1,passed:rows.filter(r=>r.id===c.id&&r.pass).length,failed:rows.filter(r=>r.id===c.id&&!r.pass)}));
 }
}finally{
 const expected=cases.reduce((n,c)=>n+c.phases.length+1,0),pass=rows.length===expected&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-memory-electrical.json',JSON.stringify({pass,expected,rows,blocked},null,2));await browser.close();
 console.log(JSON.stringify({expected,passed:rows.filter(r=>r.pass).length,failed:rows.filter(r=>!r.pass).length}));if(!pass)process.exitCode=1;
}
