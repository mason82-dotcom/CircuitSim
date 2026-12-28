// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {nativeDiodeModels,diodeCurrent,diodeLoadLine} from '../web/native-diode-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[
 {id:'DiodeElm',model:'default',supply:[1,5,-5]},
 ...['1N4148','1N4004','BAT85','1N5711'].map(model=>({id:'DiodeElm',model,supply:[5,-5]})),
 {id:'ZenerElm',model:'default-zener',supply:[-3,-10.6,5]},
 {id:'LEDElm',model:'default-led',supply:[1,5,-1]}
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
    if(p.posts!==2||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native diode geometry mismatch');
    if(!s.csModels().some(g=>g.tag==='dm'&&g.models.some(m=>m.name===c.model&&!m.shadowed&&!m.user)))throw Error('Built-in model not found: '+c.model);
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Native diode XML missing');
    e.setAttribute('mo',c.model);
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,['DUT','REF'][i])));
    parts.push(add('ExtVoltage','512 64 512 32',0,'wf="1" maxv="0" nm="STEP"'),label(512,64,'SUP'),
     add('r','512 224 576 224',0,'r="1000"'),label(512,224,'SUP'),label(576,224,'DUT'),
     add('g','960 400 960 416',0,''),label(960,400,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()===c.id),res=es.find(e=>e.getType()==='ResistorElm');
    const dump=new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml');
    const persisted=dump.documentElement.querySelector(p.tag)?.getAttribute('mo')===c.model;
    if(!device||!res||!persisted)throw Error('Native diode import/model selection mismatch');
    let index=0,start=s.getTime(),last=start;
    const state={rows:[],done:false,error:null,persisted};w.__diode=state;
    s.setExtVoltage('STEP',c.supply[0]);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime();if(t<=last)return;last=t;
      if(t-start<.002)return;
      const v=n=>s.getNodeVoltage(n);
      state.rows.push({index,time:t,supply:v('SUP'),terminal:v('DUT'),ground:v('REF'),branchA:res.getCurrent(),deviceA:device.getCurrent(),deviceV:device.getVoltageDiff()});
      index++;if(index===c.supply.length){state.done=true;return;}start=t;s.setExtVoltage('STEP',c.supply[index]);
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__diode?.done,null,{timeout:45000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__diode;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   for(const a of v.rows){
    const supply=c.supply[a.index],expected=diodeLoadLine(c.model,supply),m=nativeDiodeModels[c.model],junctionV=a.terminal-a.branchA*m.Rs;
    const tolerance=Math.max(1e-7,Math.abs(expected.currentA)*.002);
    const checks={model:v.persisted,supply:near(a.supply,supply,.001),ground:near(a.ground,0,.001),
     voltage:near(a.terminal,expected.terminalV,.002),deviceVoltage:near(a.deviceV,a.terminal,.001),
     current:near(a.branchA,expected.currentA,tolerance),device:near(a.deviceA,a.branchA,tolerance),
     branch:near(a.branchA,(a.supply-a.terminal)/1000,1e-8),law:near(a.branchA,diodeCurrent(junctionV,m),tolerance)};
    rows.push({id:c.id,model:c.model,supply,expected,actual:a,checks,pass:Object.values(checks).every(Boolean)&&!v.error&&errors.length===0});
   }
   if(v.error||v.rows.length!==c.supply.length||errors.length)rows.push({id:c.id,model:c.model,pass:false,error:v.error??'Incomplete phases or browser errors',errors});
  }catch(e){rows.push({id:c.id,model:c.model,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify({id:c.id,model:c.model,expected:c.supply.length,passed:rows.filter(r=>r.model===c.model&&r.pass).length,failed:rows.filter(r=>r.model===c.model&&!r.pass)}));
 }
}finally{
 const expected=cases.reduce((n,c)=>n+c.supply.length,0),pass=rows.length===expected&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-diode-electrical.json',JSON.stringify({pass,expected,rows,blocked},null,2));await browser.close();
 console.log(JSON.stringify({expected,passed:rows.filter(r=>r.pass).length,failed:rows.filter(r=>!r.pass).length}));if(!pass)process.exitCode=1;
}
