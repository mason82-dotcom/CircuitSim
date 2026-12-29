// SPDX-License-Identifier: GPL-2.0-or-later
// Native DC commutation reference benches; simulation only.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const phase=(supply,gate,min,max,description)=>({supply,gate,min,max,description});
const switches=sign=>[
 phase(12*sign,0,0,.0001,'blocked'),
 phase(12*sign,.2*sign,0,.0001,'subthreshold gate'),
 phase(12*sign,2*sign,.09,.12,'trigger'),
 phase(12*sign,0,.09,.12,'latch with gate removed'),
 phase(0,0,0,.0001,'commutate below holding current'),
 phase(12*sign,0,0,.0001,'blocks after commutation')
];
const diac=sign=>[
 phase(20*sign,0,0,.00001,'below breakover'),
 phase(40*sign,0,.05,.07,'above breakover'),
 phase(15*sign,0,.015,.03,'held below breakover'),
 phase(0,0,0,.00001,'below holding current'),
 phase(15*sign,0,0,.00001,'blocks after commutation')
];
const cases=[
 {id:'SCRElm',sign:1,gated:true,phases:switches(1)},
 {id:'TriacElm',sign:1,gated:true,phases:switches(1)},
 {id:'TriacElm',sign:-1,gated:true,phases:switches(-1)},
 {id:'DiacElm',sign:1,gated:false,phases:diac(1)},
 {id:'DiacElm',sign:-1,gated:false,phases:diac(-1)}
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
    const p=await s.csConstructPreview(c.id);
    if(p.posts!==(c.gated?3:2)||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native pin geometry mismatch');
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const ext=(x,name)=>parts.push(add('ExtVoltage',x+' 64 '+x+' 32',0,'wf="1" maxv="0" nm="'+name+'"'),label(x,64,name));
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,['DEVICE','REF','GATE'][i])));
    ext(512,'SUP');
    parts.push(add('r','512 224 576 224',0,'r="100"'),label(512,224,'SUP'),label(576,224,'DEVICE'));
    if(c.gated)ext(656,'GATE');
    parts.push(add('g','960 400 960 416',0,''),label(960,400,'REF'));
    await s.importCircuit(p.xml.replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),r=es.find(e=>e.getType()==='ResistorElm');
    if(!es.some(e=>e.getType()===c.id)||!r)throw Error('Native power circuit import mismatch');
    let index=0,start=s.getTime(),last=start;
    const state={rows:[],done:false,error:null};w.__power=state;
    const drive=i=>{s.setExtVoltage('SUP',c.phases[i].supply);if(c.gated)s.setExtVoltage('GATE',c.phases[i].gate);};
    drive(0);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime();if(t<=last)return;last=t;
      if(t-start<.002)return;
      const v=n=>s.getNodeVoltage(n);
      state.rows.push({index,time:t,supply:v('SUP'),device:v('DEVICE'),gate:c.gated?v('GATE'):0,ref:v('REF'),current:r.getCurrent()});
      index++;if(index===c.phases.length){state.done=true;return;}start=t;drive(index);
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__power?.done,null,{timeout:45000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__power;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   for(const a of v.rows){
    const p=c.phases[a.index],i=c.sign*a.current;
    const checks={supply:near(a.supply,p.supply,.001),gate:near(a.gate,p.gate,.001),ground:near(a.ref,0,.001),branch:near(a.current,(a.supply-a.device)/100,1e-7),state:Number.isFinite(i)&&i>=p.min-1e-9&&i<=p.max};
    rows.push({id:c.id,sign:c.sign,description:p.description,expected:p,actual:a,checks,pass:Object.values(checks).every(Boolean)&&!v.error&&errors.length===0});
   }
   if(v.error||v.rows.length!==c.phases.length||errors.length)rows.push({id:c.id,sign:c.sign,pass:false,error:v.error??'Incomplete phases or browser errors',errors});
  }catch(e){rows.push({id:c.id,sign:c.sign,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify({id:c.id,sign:c.sign,expected:c.phases.length,passed:rows.filter(r=>r.id===c.id&&r.sign===c.sign&&r.pass).length,failed:rows.filter(r=>r.id===c.id&&r.sign===c.sign&&!r.pass)}));
 }
}finally{
 const expected=cases.reduce((n,c)=>n+c.phases.length,0),pass=rows.length===expected&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-power-electrical.json',JSON.stringify({pass,expected,rows,blocked},null,2));await browser.close();
 console.log(JSON.stringify({expected,passed:rows.filter(r=>r.pass).length,failed:rows.filter(r=>!r.pass).length}));
 if(!pass)process.exitCode=1;
}
