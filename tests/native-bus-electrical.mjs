// SPDX-License-Identifier: GPL-2.0-or-later
// Native four-bit bus source and splitter, tested with every input word.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const ids=['BusLogicInputElm','BusSplitterElm'],loads=[1000,1500,2200,3300],hi=3.3,lo=.4;
try{
 for(let word=0;word<16;word++){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csConstructPreview==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,{word,loads,hi,lo})=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);
    const src=await s.csConstructPreview('BusLogicInputElm'),p=await s.csConstructPreview('BusSplitterElm');
    if(src.posts!==4||p.posts!==8||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native bus geometry mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    const srcDoc=new w.DOMParser().parseFromString(src.xml,'application/xml'),srcEl=srcDoc.documentElement.querySelector(src.tag);
    if(!e||!srcEl)throw Error('Native bus XML missing');
    const [bus]=p.coordinates,outs=p.coordinates.slice(4);
    if(p.coordinates.slice(0,4).some(q=>q.x!==bus.x||q.y!==bus.y)||new Set(outs.map(q=>q.x+','+q.y)).size!==4)throw Error('Invalid four-bit pin geometry');
    e.setAttribute('bi','4');srcEl.setAttribute('bw','4');srcEl.setAttribute('va',String(word));srcEl.setAttribute('hi',String(hi));srcEl.setAttribute('lo',String(lo));
    srcEl.setAttribute('x',[bus.x,bus.y,bus.x-64,bus.y].join(' '));
    doc.documentElement.appendChild(doc.importNode(srcEl,true));
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    outs.forEach(({x,y},i)=>{
     const yy=400+64*i;
     parts.push(label(x,y,'BIT'+i),add('r','640 '+yy+' 704 '+yy,0,'r="'+loads[i]+'"'),label(640,yy,'BIT'+i),label(704,yy,'REF'));
    });
    parts.push(add('g','960 400 960 416',0,''),label(960,400,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),rs=es.filter(e=>e.getType()==='ResistorElm');
    if(rs.length!==4||!es.some(e=>e.getType()==='BusLogicInputElm')||!es.some(e=>e.getType()==='BusSplitterElm'))throw Error('Native bus fixture import mismatch');
    const start=s.getTime();w.__bus=null;
    s.ontimestep=()=>{
     if(w.__bus||s.getTime()-start<.002)return;
     const v=n=>s.getNodeVoltage(n);
     const saved=new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml').documentElement;
     const a=saved.querySelector(src.tag),b=saved.querySelector(p.tag);
     w.__bus={bits:loads.map((_,i)=>v('BIT'+i)),currents:rs.map(r=>r.getCurrent()),ref:v('REF'),source:{width:Number(a?.getAttribute('bw')),word:Number(a?.getAttribute('va')??0),hi:Number(a?.getAttribute('hi')??5),lo:Number(a?.getAttribute('lo')??0)},splitterWidth:Number(b?.getAttribute('bi'))};
    };s.setSimRunning(true);
   },{word,loads,hi,lo});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__bus!==null,null,{timeout:30000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__bus;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t,expected=loads.map((_,i)=>word&(1<<i)?hi:lo);
   const checks={ground:near(v.ref,0,1e-8),voltage:expected.every((x,i)=>near(v.bits[i],x,.001)),load:expected.every((x,i)=>near(v.currents[i],x/loads[i],1e-8)),ohm:v.bits.every((x,i)=>near(v.currents[i],(x-v.ref)/loads[i],1e-8)),source:v.source.width===4&&v.source.word===word&&near(v.source.hi,hi,1e-8)&&near(v.source.lo,lo,1e-8),splitter:v.splitterWidth===4,errors:errors.length===0};
   for(const id of ids)rows.push({id,word,expected,actual:v,checks,pass:Object.values(checks).every(Boolean)});
  }catch(e){for(const id of ids)rows.push({id,word,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.slice(-2)));
 }
}finally{
 const pass=rows.length===32&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-bus-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
