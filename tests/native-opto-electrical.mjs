// SPDX-License-Identifier: GPL-2.0-or-later
// Native optocoupler DC transfer under non-saturating output load.
// Offset output reference tests common-mode independence, not insulation rating.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
// Expr.SELECT chooses its second branch when its first argument is positive.
function baseCurrent(i,ctr){
 const a=(-8e10*i**5+8e8*i**4-3e6*i**3+5177.2*i*i+.2453*i-.00005)*1.04/700;
 const b=(9e6*i**5-998113*i**4+42174*i**3-861.32*i*i+9.0836*i-.0078)*.945/700;
 return ctr*Math.max(0,Math.min(.0001,i>.003?b:a));
}
const cases=[.5,1,2].flatMap(ctr=>[0,2].map(offset=>({ctr,offset})));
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
    const p=await s.csConstructPreview('OptocouplerElm');
    if(p.posts!==4||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native optocoupler pin geometry mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    e.setAttribute('ctr',String(c.ctr));e.setAttribute('dmo','default-optocoupler-led');
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,['ANODE','REF','COLLECTOR','EMITTER'][i])));
    parts.push(add('ExtVoltage','512 64 512 32',0,'wf="1" maxv="0" nm="DRIVE"'),label(512,64,'DRIVE'),
     add('R','656 64 656 32',0,'wf="0" maxv="'+(12+c.offset)+'"'),label(656,64,'SUP'),
     add('R','800 64 800 32',0,'wf="0" maxv="'+c.offset+'"'),label(800,64,'EMITTER'),
     add('r','512 224 576 224',0,'r="1000"'),label(512,224,'DRIVE'),label(576,224,'ANODE'),
     add('r','656 224 720 224',0,'r="100"'),label(656,224,'SUP'),label(720,224,'COLLECTOR'),
     add('g','960 400 960 416',0,''),label(960,400,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),res=es.filter(e=>e.getType()==='ResistorElm');
    const exported=new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml').documentElement.querySelector(p.tag);
    if(!es.some(e=>e.getType()==='OptocouplerElm')||res.length!==2||Number(exported?.getAttribute('ctr'))!==c.ctr||exported?.getAttribute('dmo')!=='default-optocoupler-led')throw Error('Native optocoupler parameter roundtrip mismatch');
    const phases=[0,5,0];let index=0,start=s.getTime(),last=start;
    const state={rows:[],done:false,error:null};w.__opto=state;
    s.setExtVoltage('DRIVE',0);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime();if(t<=last)return;last=t;
      if(t-start<.002)return;
      const v=n=>s.getNodeVoltage(n);
      state.rows.push({index,time:t,drive:v('DRIVE'),anode:v('ANODE'),ref:v('REF'),sup:v('SUP'),collector:v('COLLECTOR'),emitter:v('EMITTER'),inputA:res[0].getCurrent(),outputA:res[1].getCurrent()});
      index++;if(index===phases.length){state.done=true;return;}start=t;s.setExtVoltage('DRIVE',phases[index]);
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__opto?.done,null,{timeout:45000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__opto;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   for(const a of v.rows){
    const on=a.index===1,expectedDrive=on?5:0,expectedOut=700*baseCurrent(a.inputA,c.ctr);
    // Finite collector voltage and the native transistor model modify the
    // ideal beta*Ib prediction. This is a bounded active-region check.
    const expectedInput=1.714e-7*Math.expm1((a.anode-a.ref)/(4.077*.025865));
    const checks={sources:near(a.drive,expectedDrive,.001)&&near(a.sup,12+c.offset,.001)&&near(a.emitter,c.offset,.001)&&near(a.ref,0,.001),
     input:near(a.inputA,(a.drive-a.anode)/1000,1e-8)&&near(a.inputA,expectedInput,1e-7),
     output:near(a.outputA,(a.sup-a.collector)/100,1e-8),
     state:on?a.inputA>.002&&a.inputA<.005&&expectedOut>.0005&&a.collector-a.emitter>5&&near(a.outputA,expectedOut,Math.max(.00005,expectedOut*.12)):Math.abs(a.inputA)<1e-7&&Math.abs(a.outputA)<1e-6,
     errors:errors.length===0};
    rows.push({...c,id:'OptocouplerElm',phase:a.index,checks,expectedOutA:expectedOut,actual:a,pass:Object.values(checks).every(Boolean)&&!v.error});
   }
   if(v.error||v.rows.length!==3||errors.length)rows.push({...c,id:'OptocouplerElm',pass:false,error:v.error??'Incomplete phases or browser errors',errors});
  }catch(e){rows.push({...c,id:'OptocouplerElm',pass:false,error:String(e.message??e),errors});}finally{await page.close();}
 }
}finally{
 const transfers=rows.filter(r=>r.phase===1),pairs=[.5,1,2].map(ctr=>{
  const [a,b]=transfers.filter(r=>r.ctr===ctr);
  return {ctr,pass:!!a?.pass&&!!b?.pass&&Math.abs(a.actual.inputA-b.actual.inputA)<1e-8&&Math.abs(a.actual.outputA-b.actual.outputA)<1e-7};
 });
 const ratios=[0,2].map(offset=>{
  const a=transfers.filter(r=>r.offset===offset).sort((a,b)=>a.ctr-b.ctr);
  return {offset,pass:a.length===3&&a.every(r=>r.pass)&&a[1].actual.outputA>a[0].actual.outputA*1.8&&a[2].actual.outputA>a[1].actual.outputA*1.8};
 });
 const pass=rows.length===18&&rows.every(r=>r.pass)&&pairs.every(r=>r.pass)&&ratios.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-opto-electrical.json',JSON.stringify({pass,rows,pairs,ratios,blocked},null,2));await browser.close();
 console.log(JSON.stringify({expected:18,passed:rows.filter(r=>r.pass).length,pairs,ratios,failed:rows.filter(r=>!r.pass)}));
 if(!pass)process.exitCode=1;
}
