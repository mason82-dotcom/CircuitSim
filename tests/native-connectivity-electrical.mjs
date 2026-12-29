// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[
 ...[5,-5].map(supply=>({id:'WireElm',supply})),
 ...[5,-5].map(supply=>({id:'RoutedWireElm',supply})),
 ...[0,1,2,3].map(symbol=>({id:'GroundElm',symbol,supply:5})),
 ...[5,-5].map(supply=>({id:'LabeledNodeElm',supply,linked:true})),
 {id:'LabeledNodeElm',supply:5,linked:false}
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
    const p=await s.csConstructPreview(c.id),routed=c.id==='RoutedWireElm',wire=c.id==='WireElm'||routed,ground=c.id==='GroundElm';
    if(p.posts!==(wire?2:1)||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native connectivity pin mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Native element XML missing');
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const [{x,y}]=p.coordinates;
    // Measurement labels use distinct names; only the DUT can join SUP and OUT.
    if(wire){
     if(routed){
      e.setAttribute('x','128 128 256 128');e.textContent='128,128;128,192;256,192;256,128';
      parts.push(label(128,128,'SUP'),label(256,128,'OUT'));
      // A separately driven node at a bend must not be joined to the routed net.
      parts.push(add('R','128 192 96 192',0,'wf="0" maxv="2"'),label(128,192,'CROSS'));
     }else parts.push(label(x,y,'SUP'),label(p.coordinates[1].x,p.coordinates[1].y,'OUT'));
    }else if(ground){
     e.setAttribute('sy',String(c.symbol));parts.push(label(x,y,'REF'));
     parts.push(add('w','640 224 704 224',0,''),label(640,224,'SUP'),label(704,224,'OUT'));
    }else{
     e.setAttribute('te','DUT_LINK');parts.push(label(x,y,'SUP'),label(704,320,c.linked?'DUT_LINK':'DUT_OTHER'),label(704,320,'OUT'));
    }
    parts.push(add('R','512 64 512 32',0,'wf="0" maxv="'+c.supply+'"'),label(512,64,'SUP'),
      add('r','512 400 576 400',0,'r="1000"'),label(512,400,'OUT'),label(576,400,'REF'));
    if(!ground)parts.push(add('g','960 400 960 416',0,''),label(960,400,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()===c.id),res=es.find(e=>e.getType()==='ResistorElm');
    if(!device||!res)throw Error('Connectivity fixture import mismatch');
    const start=s.getTime();w.__connectivity=null;
    s.ontimestep=()=>{
     if(w.__connectivity||s.getTime()-start<.002)return;
     const v=n=>s.getNodeVoltage(n);
     const saved=new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml').documentElement;
     const element=saved.querySelector(p.tag);
     w.__connectivity={supply:v('SUP'),out:v('OUT'),ref:v('REF'),loadA:res.getCurrent(),deviceA:device.getCurrent(),symbol:element?.getAttribute('sy')??'0',route:element?.textContent??'',cross:routed?v('CROSS'):null,labels:[...saved.querySelectorAll('ln')].map(e=>e.getAttribute('te'))};
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__connectivity!==null,null,{timeout:30000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__connectivity;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t,expected=c.linked===false?0:c.supply;
   const checks={supply:near(v.supply,c.supply,.001),ground:near(v.ref,0,.001),output:near(v.out,expected,.001),load:near(v.loadA,expected/1000,1e-8),ohm:near(v.loadA,(v.out-v.ref)/1000,1e-8),errors:errors.length===0};
   if(c.id==='WireElm'||c.id==='RoutedWireElm')checks.wireCurrent=near(v.deviceA,expected/1000,1e-8);
   if(c.id==='RoutedWireElm'){checks.route=v.route==='128,128;128,192;256,192;256,128';checks.isolation=near(v.cross,2,.001);}
   if(c.id==='GroundElm')checks.symbol=Number(v.symbol)===c.symbol;
   if(c.id==='LabeledNodeElm')checks.labels=v.labels.filter(n=>n==='DUT_LINK').length===(c.linked?2:1)&&v.labels.includes(c.linked?'DUT_LINK':'DUT_OTHER');
   rows.push({...c,expected:{out:expected,loadA:expected/1000},actual:v,checks,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-connectivity-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
