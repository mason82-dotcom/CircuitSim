// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {fitFundamental,phasorRatio} from '../web/native-magnetic-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const fs=1/(2*Math.PI*Math.sqrt(.001*1e-6)),fp=fs*Math.sqrt(1+1e-6/.2e-6);
const cases=[
 ...[10e-6,5e-6].map(dt=>({id:'MemristorElm',dt})),
 ...[.7*fs,fs,fp].map(frequency=>({id:'CrystalElm',frequency,dt:1/(500*frequency)})),
 ...[1,-1].map(sign=>({id:'SparkGapElm',sign,dt:25e-6})),
 ...[10e-6,5e-6].map(dt=>({id:'TimeDelayRelayElm',dt}))
];
const spark=[20,40,15,0,15],on=[false,true,true,false,false];
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csConstructPreview==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,{c,spark})=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);
    const p=await s.csConstructPreview(c.id),mem=c.id==='MemristorElm',crystal=c.id==='CrystalElm',relay=c.id==='TimeDelayRelayElm';
    const names=relay?['VIN','REF','SUP','OUT']:['OUT','REF'];
    if(p.posts!==names.length||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native state/resonance pin mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    doc.documentElement.setAttribute('ts',String(c.dt));
    const attrs=mem?{ron:100,rof:1000,do:5e-9,to:1e-8,mo:1e-13}:crystal?{pc:.2e-6,sc:1e-6,in:.001,r:10}:relay?{ond:.0005,ofd:.0007,onr:10,ofr:1000000}:{on:100,of:1e8,br:30,ho:.05};
    for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const rail=(x,n,attrs)=>parts.push(add('R',x+' 64 '+x+' 32',0,attrs),label(x,64,n));
    const input=(x,n)=>parts.push(add('ExtVoltage',x+' 64 '+x+' 32',0,'wf="1" maxv="0" nm="'+n+'"'),label(x,64,n));
    const res=(x,a,b,r)=>parts.push(add('r',x+' 400 '+(x+64)+' 400',0,'r="'+r+'"'),label(x,400,a),label(x+64,400,b));
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,names[i])));
    if(relay){rail(800,'SUP','wf="0" maxv="5"');input(944,'DRIVE');res(800,'OUT','REF',1000);res(944,'DRIVE','VIN',100);}
    else{if(crystal)rail(800,'SUP','wf="1" fr="'+c.frequency+'" maxv="1"');else input(800,'SUP');res(800,'SUP','OUT',crystal?50:100);}
    parts.push(add('g','704 640 704 656',0,''),label(704,640,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()===c.id),rs=es.filter(e=>e.getType()==='ResistorElm');
    const el=new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml').documentElement.querySelector(p.tag);
    if(!device||rs.length!==(relay?2:1)||!el)throw Error('Native state/resonance import mismatch');
    const start=s.getTime(),state={rows:[],done:false,error:null,params:Object.fromEntries([...el.attributes].map(a=>[a.name,a.value])),saved:null};w.__stateRes=state;
    let last=start,index=0,event=0,steps=0;
    const schedule=relay?[[.001,5],[.0012,0],[.002,5],[.0035,0],[.0037,5],[.0045,0],[.006,2.4],[.0068,0]]:[[.003,-5],[.006,5]];
    if(relay)s.setExtVoltage('DRIVE',0);else if(!crystal)s.setExtVoltage('SUP',mem?5:spark[0]*c.sign);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const t=now-start,v=n=>s.getNodeVoltage(n);
      const row={index,t,ref:v('REF'),sup:v('SUP'),out:v('OUT'),current:rs[0].getCurrent(),...(relay?{drive:v('DRIVE'),vin:v('VIN'),coil:rs[1].getCurrent()}:{device:device.getCurrent()})};
      if(!Object.values(row).every(Number.isFinite))throw Error('Nonfinite state/resonance sample');
      if(crystal){if(t>=12/c.frequency)state.rows.push(row);if(t>=16/c.frequency)state.done=true;}
      else if(mem||relay){
       state.rows.push(row);
       if(event<schedule.length&&t>=schedule[event][0])s.setExtVoltage(relay?'DRIVE':'SUP',schedule[event++][1]);
       if(t>=(mem?.009:.008)){state.done=true;if(mem)state.saved=s.exportCircuit();}
      }else if(++steps===8){
       state.rows.push(row);steps=0;index++;if(index===spark.length)state.done=true;else s.setExtVoltage('SUP',spark[index]*c.sign);
      }
      if(state.rows.length>10000)throw Error('Sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },{c,spark});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__stateRes?.done,null,{timeout:60000});
   const state=await frame.evaluate(async(f,c)=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;
    const state=w.__stateRes;
    if(state.saved){
     const read=xml=>{const e=new w.DOMParser().parseFromString(xml,'application/xml').documentElement.querySelector('m');return e?Number(e.getAttribute('do')):null;};
     const before=read(state.saved);await s.importCircuit(state.saved,false);state.roundtrip={before,after:read(s.exportCircuit())};
    }
    return state;
   },c);
   const a=state.rows,p=state.params,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   if(a.length<1)throw Error('No accepted state/resonance samples: '+state.error);
   const baseChecks={errors:errors.length===0&&!state.error,ground:a.every(z=>near(z.ref,0,1e-8))};
   if(c.id==='SparkGapElm'){
    for(const z of a){
     const R=on[z.index]?100:1e8,expected=c.sign*spark[z.index]/(R+100);
     const checks={...baseChecks,params:Number(p.on)===100&&Number(p.of)===1e8&&Number(p.br)===30&&Number(p.ho)===.05,supply:near(z.sup,c.sign*spark[z.index],1e-8),voltage:near(z.out,R*expected,1e-7),current:near(z.current,expected,1e-9)&&near(z.device,z.current,1e-9)};
     rows.push({...c,phase:z.index,expectedA:expected,actual:z,checks,pass:Object.values(checks).every(Boolean)});
    }
    if(a.length!==spark.length)rows.push({...c,pass:false,error:'Incomplete spark phases'});
    continue;
   }
   let checks={...baseChecks},evidence={samples:a.length};
   if(c.id==='MemristorElm'){
    // Native stamp uses previous width, then updates width from previous
    // current. Reconstruct width from measured resistance and check lagged
    // explicit Euler law with actual accepted step widths.
    const width=z=>Math.max(0,Math.min(1,(1000-z.out/z.current)/900));
    let residual=0,branch=0;const measured=a.filter(z=>Math.abs(z.sup)>4.99&&Math.abs(z.current)>1e-6);
    for(let j=2;j<measured.length;j++){
     const x=measured[j-2],y=measured[j-1],z=measured[j];
     const expected=Math.max(0,Math.min(1,width(y)+(y.t-x.t)*1e5*x.current));
     residual=Math.max(residual,Math.abs(width(z)-expected));
    }
    for(const z of measured)branch=Math.max(branch,Math.abs(z.current-(z.sup-z.out)/100),Math.abs(z.device-z.current));
    const first=measured.filter(z=>z.t<.003).at(-1),negative=measured.filter(z=>z.t>.004&&z.t<.006).at(-1),last=measured.at(-1),rt=state.roundtrip;
    Object.assign(checks,{params:Number(p.ron)===100&&Number(p.rof)===1000&&Number(p.to)===1e-8&&Number(p.mo)===1e-13,coverage:a.length>=Math.floor(.009/c.dt)-2&&measured.length>=a.length-2,
      recurrence:residual<1e-6,branch:branch<1e-8,bounds:measured.every(z=>z.out/z.current>=100-1e-6&&z.out/z.current<=1000+1e-6),
      memory:!!first&&!!negative&&width(first)>.99&&width(negative)<.01&&width(last)>.99,roundtrip:!!rt&&Number.isFinite(rt.before)&&near(rt.before,rt.after,1e-16)&&rt.before>9.9e-9});
    evidence={...evidence,maxWidthResidual:residual,maxBranchA:branch,firstWidth:first&&width(first),negativeWidth:negative&&width(negative),finalWidth:width(last),roundtrip:rt};
   }else if(c.id==='CrystalElm'){
    const samples=a.map(z=>[z.t,z.sup,z.out,z.current]),input=fitFundamental(samples,c.frequency,1),output=fitFundamental(samples,c.frequency,2),gain=phasorRatio(input,output);
    // Pinned CrystalElm creates its internal InductorElm through loadComposite.
    // The new-element constructor includes 1 ohm series resistance, retained
    // by CompositeElm state restoration. Add it to the explicit 10 ohm R.
    const motionalR=10+1,w=2*Math.PI*c.frequency,X=w*.001-1/(w*1e-6),den=motionalR**2+X*X,Yr=motionalR/den,Yi=w*.2e-6-X/den,gr=1+50*Yr,gi=50*Yi,D=gr*gr+gi*gi;
    const expected={real:gr/D,imag:-gi/D};
    let branch=0;for(const z of a)branch=Math.max(branch,Math.abs(z.current-(z.sup-z.out)/50),Math.abs(z.current-z.device));
    Object.assign(checks,{params:Number(p.pc)===.2e-6&&Number(p.sc)===1e-6&&Number(p.in)===.001&&Number(p.r)===10,coverage:a.length>=1900,source:near(input.amplitude,1,.002),gain:near(gain.real,expected.real,.01)&&near(gain.imag,expected.imag,.01),stationary:output.maxResidual<.003,branch:branch<1e-8});
    evidence={...evidence,gain,expected,motionalR,branch,maxFitResidual:output.maxResidual,seriesHz:fs,losslessParallelHz:fp};
   }else{
    const edges=[],drive=[];
    for(let j=1;j<a.length;j++){const x=a[j-1],z=a[j];if((x.out>2.5)!==(z.out>2.5))edges.push({t:z.t,high:z.out>2.5});if((x.vin>2.5)!==(z.vin>2.5))drive.push({t:z.t,high:z.vin>2.5});}
    const rise=drive.filter(e=>e.high),fall=drive.filter(e=>!e.high);
    Object.assign(checks,{params:Number(p.ond)===.0005&&Number(p.ofd)===.0007&&Number(p.onr)===10&&Number(p.ofr)===1000000,coverage:a.length>=Math.floor(.008/c.dt)-2,
      branches:a.every(z=>near(z.sup,5,1e-8)&&near(z.coil,(z.drive-z.vin)/100,1e-8)&&near(z.coil,z.vin/10000,1e-8)&&near(z.current,z.out/1000,1e-8)&&near(z.out,5*1000/(1000+(z.out>2.5?10:1000000)),1e-7)),
      switching:rise.length===3&&fall.length===3&&edges.length===2&&edges[0].high&&!edges[1].high&&near(edges[0].t,rise[1].t+.0005,3*c.dt)&&near(edges[1].t,fall[2].t+.0007,3*c.dt)});
    evidence={...evidence,edges,drive};
   }
   rows.push({...c,checks,evidence,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
 }
}finally{
 const expected=17,pass=rows.length===expected&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-state-resonance-electrical.json',JSON.stringify({pass,expected,rows,blocked},null,2));
 for(const id of [...new Set(cases.map(c=>c.id))])console.log(JSON.stringify({id,passed:rows.filter(r=>r.id===id&&r.pass).length,failed:rows.filter(r=>r.id===id&&!r.pass)}));
 await browser.close();if(!pass)process.exitCode=1;
}
