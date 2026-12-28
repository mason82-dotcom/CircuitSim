// SPDX-License-Identifier: GPL-2.0-or-later
// Native generic triode DC load-line reference. Simulation only.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[-2,-.8,-.4,0].map(grid=>({grid,supply:100,load:10000,mu:93,kg:680}));
const plateCurrent=(plate,grid,c)=>grid+plate/c.mu<0?plate*1e-8:Math.pow(grid+plate/c.mu,1.5)/c.kg;
function loadLine(c){
 let lo=0,hi=c.supply;
 for(let j=0;j<100;j++){const v=(lo+hi)/2;if((c.supply-v)/c.load>plateCurrent(v,c.grid,c))lo=v;else hi=v;}
 const plate=(lo+hi)/2;return {plateV:plate,currentA:(c.supply-plate)/c.load};
}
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
    const p=await s.csConstructPreview('TriodeElm');
    if(p.posts!==3||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native triode pin geometry mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),elm=doc.documentElement.querySelector(p.tag);
    if(!elm||Number(elm.getAttribute('mu'))!==c.mu||Number(elm.getAttribute('kg'))!==c.kg)throw Error('Unexpected original triode defaults');
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,['PLATE','GRID','REF'][i])));
    parts.push(add('R','512 64 512 32',0,'wf="0" maxv="'+c.supply+'"'),label(512,64,'SUP'),add('R','656 64 656 32',0,'wf="0" maxv="'+c.grid+'"'),label(656,64,'GRID'));
    parts.push(add('r','512 224 576 224',0,'r="'+c.load+'"'),label(512,224,'SUP'),label(576,224,'PLATE'),add('g','960 400 960 416',0,''),label(960,400,'REF'));
    await s.importCircuit(p.xml.replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),tube=es.find(e=>e.getType()==='TriodeElm'),r=es.find(e=>e.getType()==='ResistorElm');
    if(!tube||!r)throw Error('Native triode import mismatch');
    const start=s.getTime();w.__triode=null;
    s.ontimestep=()=>{if(w.__triode||s.getTime()-start<.003)return;
     const v=n=>s.getNodeVoltage(n);
     w.__triode={supply:v('SUP'),plate:v('PLATE'),grid:v('GRID'),ref:v('REF'),current:r.getCurrent(),cathodeCurrent:tube.getCurrent()};
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__triode!==null,null,{timeout:30000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__triode;});
   const expected=loadLine(c),near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   // Negative/zero grid bias: no positive grid conduction in the native model.
   const checks={supply:near(v.supply,c.supply,.001),grid:near(v.grid,c.grid,.001),ground:near(v.ref,0,.001),
    plate:near(v.plate,expected.plateV,.03),current:near(v.current,expected.currentA,3e-6),
    branch:near(v.current,(v.supply-v.plate)/c.load,1e-7),law:near(v.current,plateCurrent(v.plate-v.ref,v.grid-v.ref,c),3e-6),
    cathode:near(v.cathodeCurrent,v.current,3e-6),errors:errors.length===0};
   rows.push({...c,expected,actual:v,checks,errors,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-triode-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
