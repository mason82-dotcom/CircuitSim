// SPDX-License-Identifier: GPL-2.0-or-later
// Explicit DUT checks: resistor, native loaded potentiometer, finite-R SPST.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[
 ...[100,1000,10000].map(r=>({id:'ResistorElm',attrs:{r},upper:r,lower:1000})),
 ...[20,50,80].map(slider=>{const po=.005+.0099*slider,upper=10000*po,lower=10000*(1-po);return {id:'PotElm',attrs:{ma:10000,po},slider,upper,lower:1/(1/lower+1/1000)};}),
 ...[0,1].map(p=>({id:'SwitchElm',attrs:{p,r:10},upper:p===0?10:null,lower:1000}))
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
    const p=await s.csConstructPreview(c.id),pot=c.id==='PotElm';
    if(p.posts!==(pot?3:2)||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native passive geometry mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Native element XML missing');
    for(const [k,v] of Object.entries(c.attrs))e.setAttribute(k,String(v));
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,(pot?['SUP','REF','OUT']:['SUP','OUT'])[i])));
    parts.push(add('R','512 64 512 32',0,'wf="0" maxv="5"'),label(512,64,'SUP'),
      add('r','512 224 576 224',0,'r="1000"'),label(512,224,'OUT'),label(576,224,'REF'),
      add('g','960 400 960 416',0,''),label(960,400,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()===c.id),res=es.filter(e=>e.getType()==='ResistorElm').at(-1);
    if(!device||!res||device===res)throw Error('Native passive fixture import mismatch');
    const start=s.getTime();w.__passive=null;
    s.ontimestep=()=>{if(w.__passive||s.getTime()-start<.002)return;
      const v=n=>s.getNodeVoltage(n);
      const exported=new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml').documentElement.querySelector(p.tag);
      const params=Object.fromEntries(Object.keys(c.attrs).map(k=>[k,exported?.getAttribute(k)??null]));
      w.__passive={supply:v('SUP'),out:v('OUT'),ref:v('REF'),loadA:res.getCurrent(),deviceA:device.getCurrent(),params};
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__passive!==null,null,{timeout:30000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__passive;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   const out=c.upper===null?0:5*c.lower/(c.upper+c.lower),loadA=out/1000;
   const checks={supply:near(v.supply,5,.001),ground:near(v.ref,0,.001),output:near(v.out,out,.001),load:near(v.loadA,loadA,1e-8),ohm:near(v.loadA,v.out/1000,1e-8),
    params:Object.entries(c.attrs).every(([k,x])=>k==='p'&&x===0&&v.params[k]===null||v.params[k]!==null&&near(Number(v.params[k]),x,1e-8)),
    device:c.id==='PotElm'||near(v.deviceA,loadA,1e-8),errors:errors.length===0};
   rows.push({...c,expected:{out,loadA},actual:v,checks,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-passive-controls-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
