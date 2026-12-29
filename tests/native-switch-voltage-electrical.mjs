// SPDX-License-Identifier: GPL-2.0-or-later
// Native multi-contact switching and voltage-source placement variants.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
// Distinct signed supplies, unequal loads, explicit 10-ohm contacts.
const switches=[
 ...[0,1].map(p=>({id:'DPDTSwitchElm',p,names:['S0','O0','O1','S1','O2','O3'],supplies:[5,-3],loads:[1000,2000,1500,3000],selected:p===0?[0,-1,1,-1]:[-1,0,-1,1]})),
 ...[0,1,2,3].map(p=>({id:'MBBSwitchElm',p,names:['S0','O0','O1'],supplies:[5],loads:[1000,2000],selected:p===0?[0,-1]:p===2?[-1,0]:[0,0]})),
 ...[0,1].map(p=>({id:'CrossSwitchElm',p,names:['S0','O0','S1','O1'],supplies:[5,-3],loads:[1000,2000],selected:p===0?[0,1]:[1,0]}))
];
// Keep waveform and clock marker from the original placement constructor.
// Configure safe simulation amplitudes and a finite source resistance.
const sources=[
 {id:'DCVoltageElm',wf:0,amp:-3,bias:0,duty:.5,two:true},
 {id:'ACVoltageElm',wf:1,amp:2,bias:1,duty:.5,two:true},
 {id:'RailElm',wf:0,amp:5,bias:0,duty:.5,two:false},
 {id:'ACRailElm',wf:1,amp:2,bias:-1,duty:.5,two:false},
 {id:'SquareRailElm',wf:2,amp:2,bias:0,duty:.25,two:false},
 {id:'ClockElm',wf:2,amp:2.5,bias:2.5,duty:.5,two:false}
];
const cases=[...switches.map(c=>({...c,kind:'switch'})),...sources.map(c=>({...c,kind:'source'}))];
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
    const p=await s.csConstructPreview(c.id),isSwitch=c.kind==='switch';
    const names=isSwitch?c.names:c.two?['REF','O0']:['O0'];
    if(p.posts!==names.length||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native pin geometry mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Missing native preview XML');
    doc.documentElement.setAttribute('ts','0.000025');
    const original={wf:Number(e.getAttribute('wf')),flags:Number(e.getAttribute('f')??0)};
    const attrs=isSwitch?{p:c.p,r:10}:{maxv:c.amp,bias:c.bias,fr:100,dutyCycle:c.duty,phaseShift:0,riseTime:0,ir:100};
    for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,names[i])));
    if(isSwitch)c.supplies.forEach((v,i)=>{const x=512+i*144;parts.push(add('R',x+' 64 '+x+' 32',0,'wf="0" maxv="'+v+'"'),label(x,64,'S'+i));});
    const loads=isSwitch?c.loads:[1000];
    loads.forEach((r,i)=>{const x=512+i*144;parts.push(add('r',x+' 224 '+(x+64)+' 224',0,'r="'+r+'"'),label(x,224,'O'+i),label(x+64,224,'REF'));});
    parts.push(add('g','960 400 960 416',0,''),label(960,400,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),type=isSwitch?c.id:c.two?'VoltageElm':'RailElm',device=es.find(e=>e.getType()===type);
    const resistors=es.filter(e=>e.getType()==='ResistorElm');
    const el=new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml').documentElement.querySelector(p.tag);
    if(!device||resistors.length!==loads.length||!el)throw Error('Native fixture import mismatch');
    const params=Object.fromEntries([...el.attributes].map(a=>[a.name,a.value]));
    const start=s.getTime(),state={samples:[],last:-Infinity,done:false,error:null,params,original,type};w.__switchVoltage=state;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime()-start;if(t<=state.last)return;state.last=t;
      if(t<(isSwitch?.001:.02))return;
      const v=n=>s.getNodeVoltage(n);
      const row={t,ref:v('REF'),sup:isSwitch?c.supplies.map((_,i)=>v('S'+i)):[],out:loads.map((_,i)=>v('O'+i)),current:resistors.map(r=>r.getCurrent()),terminal:isSwitch?null:device.getVoltageDiff(),sourceCurrent:isSwitch?null:device.getCurrent()};
      if(![t,row.ref,...row.sup,...row.out,...row.current,...(isSwitch?[]:[row.terminal,row.sourceCurrent])].every(Number.isFinite))throw Error('Nonfinite fixture sample');
      state.samples.push(row);if(t>=(isSwitch?.004:.04))state.done=true;if(state.samples.length>2000)throw Error('Sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__switchVoltage?.done,null,{timeout:45000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__switchVoltage;});
   const a=v.samples,p=v.params,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   const checks={coverage:a.length>=(c.kind==='switch'?100:700)&&!v.error,ground:a.every(r=>near(r.ref,0,1e-8)),errors:errors.length===0};
   let evidence;
   if(c.kind==='switch'){
    const expected=c.loads.map((r,i)=>c.selected[i]<0?0:c.supplies[c.selected[i]]*r/(r+10));
    Object.assign(checks,{params:Number(p.p??0)===c.p&&Number(p.r)===10,
     supplies:a.every(r=>r.sup.every((x,i)=>near(x,c.supplies[i],.001))),
     paths:a.every(r=>r.out.every((x,i)=>near(x,expected[i],.001)&&near(r.current[i],expected[i]/c.loads[i],1e-8)))});
    evidence={expected,actual:a.at(-1)?.out,selected:c.selected};
   }else{
    const factor=1000/1100;
    const mean=(c.wf===0?c.amp+c.bias:c.wf===1?c.bias:c.bias+c.amp*(2*c.duty-1))*factor;
    const rms=(c.wf===0?Math.abs(c.amp+c.bias):c.wf===1?Math.sqrt(c.bias*c.bias+c.amp*c.amp/2):Math.sqrt(c.duty*(c.bias+c.amp)**2+(1-c.duty)*(c.bias-c.amp)**2))*factor;
    const min=(c.wf===0?c.amp+c.bias:c.bias-c.amp)*factor,max=(c.wf===0?c.amp+c.bias:c.bias+c.amp)*factor;
    let area=0,square=0,edges=0;
    for(let i=1;i<a.length;i++){
     const x=a[i-1],y=a[i],dt=y.t-x.t;
     area+=(x.out[0]+y.out[0])*dt/2;square+=(x.out[0]**2+y.out[0]**2)*dt/2;
     if((x.out[0]>c.bias*factor)!==(y.out[0]>c.bias*factor))edges++;
    }
    const duration=a.at(-1).t-a[0].t,actualMean=area/duration,actualRms=Math.sqrt(square/duration);
    Object.assign(checks,{params:v.original.wf===c.wf&&Number(p.wf)===c.wf&&Number(p.ir)===100&&Number(p.maxv)===c.amp&&Number(p.bias??0)===c.bias&&(c.wf===0||Number(p.fr)===100)&&near(Number(p.dutyCycle??.5),c.duty,1e-12),
     clock:(v.original.flags&1)===(c.id==='ClockElm'?1:0)&&(Number(p.f??0)&1)===(v.original.flags&1),
     terminals:a.every(r=>near(r.terminal,r.out[0],1e-8)&&near(r.current[0],r.out[0]/1000,1e-8)&&near(r.sourceCurrent,r.current[0],1e-8)),
     extrema:near(Math.min(...a.map(r=>r.out[0])),min,.003)&&near(Math.max(...a.map(r=>r.out[0])),max,.003),
     mean:near(actualMean,mean,.025),rms:near(actualRms,rms,.025),edges:c.wf===0||edges>=3&&edges<=5});
    evidence={expected:{mean,rms,min,max},actual:{mean:actualMean,rms:actualRms,edges},canonicalType:v.type};
   }
   rows.push({...c,checks,evidence,samples:a.length,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-switch-voltage-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 console.log(JSON.stringify({expected:cases.length,passed:rows.filter(r=>r.pass).length,failed:rows.filter(r=>!r.pass).length}));if(!pass)process.exitCode=1;
}
