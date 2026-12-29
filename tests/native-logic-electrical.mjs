// SPDX-License-Identifier: GPL-2.0-or-later
// Native original gate constructors and original pin positions. Independent
// truth functions and fixed 0/5 V input levels, 1k output load.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const gates=[
 ['InverterElm',1,a=>!a],['AndGateElm',2,(a,b)=>a&&b],['NandGateElm',2,(a,b)=>!(a&&b)],
 ['OrGateElm',2,(a,b)=>a||b],['NorGateElm',2,(a,b)=>!(a||b)],
 ['XorGateElm',2,(a,b)=>a!==b],['XnorGateElm',2,(a,b)=>a===b]
];
const expectedCount=26;
try{
 for(const [id,n,fn] of gates)for(let mask=0;mask<2**n;mask++){
  const bits=Array.from({length:n},(_,i)=>Boolean(mask&(1<<i))),expected=fn(...bits)?5:0;
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csConstructPreview==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,{id,n,bits})=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);
    const p=await s.csConstructPreview(id),coords=p.coordinates;
    if(p.posts!==n+1||coords.some(c=>!c||!Number.isInteger(c.x)||!Number.isInteger(c.y)))throw Error('Native pin geometry mismatch');
    // Keep original element XML intact. Add labeled source terminals at its
    // own post coordinates, then remote rails/load and explicit ground.
    const add=(tag,x,flags,attrs)=>'<'+tag+' x="'+x+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const parts=[];
    for(let i=0;i<n;i++){
     const {x,y}=coords[i],sx=320+i*112;
     parts.push(label(x,y,'IN'+i),add('R',sx+' 64 '+sx+' 32',0,'wf="0" maxv="'+(bits[i]?5:0)+'"'),label(sx,64,'IN'+i));
    }
    const o=coords[n];parts.push(label(o.x,o.y,'OUT'),add('r','320 224 384 224',0,'r="1000"'),label(320,224,'OUT'),label(384,224,'REF'),add('g','544 224 544 240',0,''),label(544,224,'REF'));
    const xml=p.xml.replace('</cir>',parts.join('')+'</cir>');
    await s.importCircuit(xml,false);const start=s.getTime();w.__logic=null;
    s.ontimestep=()=>{if(w.__logic||s.getTime()-start<.002)return;
      const es=s.getElements(),r=es.find(e=>e.getType()==='ResistorElm');
      w.__logic={input:bits.map((_,i)=>s.getNodeVoltage('IN'+i)),out:s.getNodeVoltage('OUT'),ref:s.getNodeVoltage('REF'),current:r?.getCurrent(),types:es.map(e=>e.getType())};
    };s.setSimRunning(true);
   },{id,n,bits});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__logic!==null,null,{timeout:30000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__logic;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   const checks={native:v.types.includes(id),inputs:v.input.every((a,i)=>near(a,bits[i]?5:0,.001)),output:near(v.out,expected,.001),ground:near(v.ref,0,.001),load:near(v.current,expected/1000,1e-7),errors:errors.length===0};
   rows.push({id,bits:bits.map(Number),expectedV:expected,actualV:v.out,actualInputs:v.input,checks,errors,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({id,bits:bits.map(Number),expectedV:expected,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===expectedCount&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-logic-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 console.log(JSON.stringify({expected:expectedCount,passed:rows.filter(r=>r.pass).length,failed:rows.filter(r=>!r.pass).length}));
 if(!pass)process.exitCode=1;
}
