// SPDX-License-Identifier: GPL-2.0-or-later
// Independent DC reference for the two original CCII placement variants.
// Pin coordinates follow upstream cc2.txt / cc2n.txt at the pinned revision.
// Fixed source and resistors replace their adjustable controls.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[{gain:1,y:2},{gain:-1,y:2},{gain:1,y:-2},{gain:-1,y:-2}];
const bench=({gain,y})=>[
 '$ 1 5e-6 10 50 5 50',
 '179 272 224 304 224 0 '+gain,
 'R 272 288 192 288 0 0 40 '+y+' 0 0 0.5',
 'r 272 224 144 224 0 1000',
 'g 144 224 144 240 0',
 'r 368 256 480 256 0 2000',
 'g 480 256 480 288 0'
].join('\n')+'\n';
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.getElements==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,text)=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);await s.importCircuit(text,false);
    const start=s.getTime();w.__ccii=null;
    s.ontimestep=()=>{if(w.__ccii||s.getTime()-start<.002)return;
     const es=s.getElements(),r=es.filter(e=>e.getType()==='ResistorElm'),rail=es.find(e=>e.getType()==='RailElm');
     w.__ccii={types:es.map(e=>e.getType()),r:r.map(e=>({v:e.getVoltageDiff(),i:e.getCurrent()})),rail:rail?.getVoltageDiff(),xml:s.exportCircuit()};
    };s.setSimRunning(true);
   },bench(c));
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__ccii!==null,null,{timeout:30000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__ccii;});
   const expectedX=c.y,expectedZ=c.gain*c.y*2;
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   const checks={type:v.types.filter(t=>t==='CC2Elm').length===1,branches:v.r.length===2,source:near(Math.abs(v.rail),Math.abs(c.y),.001),x:near(v.r[0]?.v,expectedX,.001),z:near(v.r[1]?.v,expectedZ,.001),ix:near(v.r[0]?.i,expectedX/1000,1e-7),iz:near(v.r[1]?.i,expectedZ/2000,1e-7),gain:new RegExp('<CC2\\b[^>]*\\bga="'+c.gain+'"').test(v.xml),errors:errors.length===0};
   rows.push({...c,expectedX,expectedZ,actualX:v.r[0]?.v,actualZ:v.r[1]?.v,sourceV:v.rail,checks,errors,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-ccii-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
