// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[
 ...[1,-1].map(sign=>({id:'PushSwitchElm',sign,ron:.5,series:1000,load:1000})),
 ...[0,1,2,3].map(scale=>({id:'OutputElm',scale,flags:scale===0?0:3,values:[-3,0,.002,3],series:1000,load:1000})),
 ...[0,5,1].map(mode=>({id:'TestPointElm',mode,values:[-3,0,4.8,5,5.2,8],series:1000,load:1000}))
];
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/circuitjs.html?uitest');
   await page.waitForFunction(()=>window.__app&&typeof window.CircuitJS1?.csConstructPreview==='function');
   const setup=await page.evaluate(async c=>{
    const w=window,s=w.CircuitJS1;s.setSimRunning(false);
    const p=await s.csConstructPreview(c.id);
    const parse=x=>new DOMParser().parseFromString(x,'application/xml'),doc=parse(p.xml),e=doc.documentElement.querySelector(p.tag);
    const push=c.id==='PushSwitchElm';
    if(!e||p.posts!==(push?2:1))throw Error('Native fixture geometry mismatch');
    doc.documentElement.setAttribute('ts','0.000025');
    const preview={momentary:e.getAttribute('mm'),position:Number(e.getAttribute('p')??0)};
    const attrs=push?{p:1,mm:true,r:c.ron}:c.id==='OutputElm'?{sc:c.scale,f:c.flags}:{me:c.mode,lb:'TP_CS',f:1};
    for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));
    const label=(x,y,nm)=>'<ln x="'+[x,y,x+32,y].join(' ')+'" f="0" te="'+nm+'"/>';
    const parts=p.coordinates.map(({x,y},i)=>label(x,y,push&&i===0?'SUP':'OUT'));
    if(push){
     parts.push('<R x="640 64 640 32" f="0" wf="0" maxv="'+5*c.sign+'"/>',label(640,64,'SUP'));
    }else if(c.id==='TestPointElm'&&c.mode===1){
     parts.push('<R x="640 64 640 32" f="0" wf="1" fr="100" maxv="6" bias="0"/>',label(640,64,'SUP'));
    }else{
     parts.push('<ExtVoltage x="640 64 640 32" f="0" wf="1" maxv="0" nm="DRIVE"/>',label(640,64,'SUP'));
    }
    if(!push)parts.push('<r x="640 128 704 128" f="0" r="'+c.series+'"/>',label(640,128,'SUP'),label(704,128,'OUT'));
    parts.push('<r x="640 224 704 224" f="0" r="'+c.load+'"/>',label(640,224,'OUT'),label(704,224,'REF'),'<g x="960 400 960 416" f="0"/>',label(960,400,'REF'));
    await s.importCircuit(new XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const saved=s.exportCircuit(),param=parse(saved).documentElement.querySelector(p.tag);
    if(!param)throw Error('Missing native export');
    const params=Object.fromEntries([...param.attributes].map(a=>[a.name,a.value]));
    await s.importCircuit(saved,false);
    const dut=w.__app.elmList.find(x=>push?x.isSwitchElm():x.getClassName()===c.id);
    const rs=s.getElements().filter(x=>x.getType()==='ResistorElm');
    if(!dut||rs.length!==(push?1:2))throw Error('Native import mismatch');
    w.__pointFixture={dut,rs};
    return {preview,params,nativeType:dut.getClassName()};
   },c);
   const measurements=[];
   const phases=c.id==='PushSwitchElm'?['initial','press','release','press','release']:c.mode===1&&c.id==='TestPointElm'?['sine']:c.values;
   for(const phase of phases){
    await page.evaluate(({c,phase})=>{
     const w=window,s=w.CircuitJS1,{dut,rs}=w.__pointFixture;
     s.setSimRunning(false);
     if(c.id==='PushSwitchElm'){
      // Use the native switch operations also called by MouseManager.
      if(phase==='press')dut.toggle();
      if(phase==='release')dut.mouseUp();
      w.__app.needAnalyze();
     }else if(phase!=='sine')s.setExtVoltage('DRIVE',phase);
     const state={rows:[],done:false,error:null},start=s.getTime();w.__pointRun=state;let last=start;
     s.ontimestep=()=>{
      if(state.done)return;
      try{
       const t=s.getTime();if(t<=last)return;last=t;
       if(t-start<(phase==='sine'?.05:.0002))return;
       const v=n=>s.getNodeVoltage(n),info=[];dut.getInfo(info);
       const z={t:t-start,supply:v('SUP'),out:v('OUT'),ref:v('REF'),load:rs.at(-1).getCurrent(),deviceCurrent:dut.getCurrent(),voltage:dut.getVoltageDiff(),info,position:dut.position??null,momentary:dut.momentary??null,selected:dut.selectedValue??null,rms:dut.rmsV??null,binary:dut.binaryLevel??null,input:rs.length===2?rs[0].getCurrent():null};
       if(![z.t,z.supply,z.out,z.ref,z.load,z.deviceCurrent,z.voltage].every(Number.isFinite))throw Error('Nonfinite point sample');
       state.rows.push(z);if(t-start>=(phase==='sine'?.07:.0004))state.done=true;
      }catch(e){state.error=String(e.message??e);state.done=true;}
     };s.setSimRunning(true);
    },{c,phase});
    await page.waitForFunction(()=>window.__pointRun?.done,null,{timeout:60000});
    const v=await page.evaluate(()=>{window.CircuitJS1.setSimRunning(false);window.CircuitJS1.ontimestep=null;return window.__pointRun;});
    if(v.error||v.rows.length<3)throw Error('Insufficient native samples: '+v.error);
    const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
    const checks=v.rows.every(z=>{
     if(!near(z.ref,0,1e-8)||!near(z.load,z.out/c.load,1e-8))return false;
     if(c.id==='PushSwitchElm'){
      const closed=phase==='press',out=closed?5*c.sign*c.load/(c.load+c.ron):0;
      return z.position===(closed?0:1)&&z.momentary===true&&near(z.supply,5*c.sign,1e-8)&&near(z.out,out,1e-8)&&near(z.deviceCurrent,z.load,1e-8)&&near(z.voltage,z.supply-z.out,1e-8);
     }
     if(!near(z.out,z.supply*c.load/(c.load+c.series),1e-8)||!near(z.voltage,z.out,1e-8)||!near(z.input,z.load,1e-8)||!near(z.deviceCurrent,0,1e-8))return false;
     if(c.id==='OutputElm')return near(z.supply,phase,1e-8)&&z.info.some(x=>x.startsWith('V ='));
     if(c.mode===0)return near(z.supply,phase,1e-8)&&near(z.selected,z.out,1e-8);
     if(c.mode===5)return near(z.supply,phase,1e-8)&&z.binary===(z.out>=2.5?1:0)&&z.selected===z.binary;
     // Symmetric zero-offset sine: either half-cycle has the same RMS.
     return near(z.rms,3/Math.sqrt(2),.04)&&near(z.selected,z.rms,1e-12);
    });
    measurements.push({phase,pass:checks,samples:v.rows.length,first:v.rows[0],last:v.rows.at(-1)});
   }
   const p=setup.params,params=c.id==='PushSwitchElm'?setup.preview.momentary==='true'&&setup.preview.position===1&&p.mm==='true'&&Number(p.p)===1&&Number(p.r)===c.ron:c.id==='OutputElm'?Number(p.sc??0)===c.scale&&(Number(p.f??0)&3)===c.flags:Number(p.me??0)===c.mode&&p.lb==='TP_CS';
   const checks={errors:errors.length===0,params,coverage:measurements.length===phases.length,electrical:measurements.every(x=>x.pass)};
   rows.push({...c,checks,evidence:{setup,measurements},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-push-and-testpoint.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
