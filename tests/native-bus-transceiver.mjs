// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[true,false].flatMap(aToB=>[true,false].flatMap(enabled=>[0,5,10,15].map(word=>({id:'BusTransceiverElm',aToB,enabled,word}))));
const loads=[1000,1500,2200,3300],bias=2;
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csConstructPreview==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,{c,loads,bias})=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);
    const p=await s.csConstructPreview(c.id);
    if(p.posts!==10||new Set(p.coordinates.map(q=>q.x+','+q.y)).size!==10)throw Error('Expected separate-pin native four-bit geometry');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Native bus transceiver XML missing');
    e.setAttribute('db','4');e.setAttribute('bo','0');e.setAttribute('hv','5');
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const rail=(x,n,v)=>parts.push(add('R',x+' 64 '+x+' 32',0,'wf="0" maxv="'+v+'"'),label(x,64,n));
    const names=['OE','DIR',...Array.from({length:4},(_,i)=>(c.aToB?'IN':'OUT')+i),...Array.from({length:4},(_,i)=>(c.aToB?'OUT':'IN')+i)];
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,names[i])));
    rail(512,'OE',c.enabled?0:5);rail(640,'DIR',c.aToB?5:0);rail(768,'BIAS',bias);
    loads.forEach((r,i)=>{
     rail(896+128*i,'IN'+i,c.word&(1<<i)?3.3:.4);
     const yy=400+64*i;
     parts.push(add('r','640 '+yy+' 704 '+yy,0,'r="'+r+'"'),label(640,yy,'OUT'+i),label(704,yy,'BIAS'));
    });
    parts.push(add('g','960 720 960 736',0,''),label(960,720,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),rs=es.filter(e=>e.getType()==='ResistorElm');
    if(rs.length!==4||!es.some(e=>e.getType()===c.id))throw Error('Native transceiver import mismatch');
    const start=s.getTime();w.__transceiver=null;
    s.ontimestep=()=>{
     if(w.__transceiver||s.getTime()-start<.002)return;
     const v=n=>s.getNodeVoltage(n);
     const a=new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml').documentElement.querySelector(p.tag);
     w.__transceiver={input:loads.map((_,i)=>v('IN'+i)),output:loads.map((_,i)=>v('OUT'+i)),currents:rs.map(r=>r.getCurrent()),oe:v('OE'),dir:v('DIR'),bias:v('BIAS'),ref:v('REF'),width:Number(a?.getAttribute('db')),order:Number(a?.getAttribute('bo')??0),high:Number(a?.getAttribute('hv')??5)};
    };s.setSimRunning(true);
   },{c,loads,bias});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__transceiver!==null,null,{timeout:30000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__transceiver;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   // Native stage: fixed 1-ohm enabled output and 10-Gohm disabled
   // output resistance, source pin leakage 100 Mohm. Inputs are ideal rails.
   const rd=c.enabled?1:1e10;
   const expected=loads.map((r,i)=>((c.word&(1<<i)?5:0)*r+bias*rd)/(r+rd));
   const checks={ground:near(v.ref,0,1e-8),controls:near(v.oe,c.enabled?0:5,1e-8)&&near(v.dir,c.aToB?5:0,1e-8)&&near(v.bias,bias,1e-8),inputs:v.input.every((x,i)=>near(x,c.word&(1<<i)?3.3:.4,1e-8)),outputs:v.output.every((x,i)=>near(x,expected[i],1e-5)),load:v.currents.every((x,i)=>near(x,(expected[i]-bias)/loads[i],1e-8)),ohm:v.currents.every((x,i)=>near(x,(v.output[i]-v.bias)/loads[i],1e-8)),params:v.width===4&&v.order===0&&v.high===5,errors:errors.length===0};
   rows.push({...c,expected,actual:v,checks,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-bus-transceiver.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
