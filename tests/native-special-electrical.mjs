// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {tunnelCurrent,tunnelLoadLine,amVoltage,fmVoltage} from '../web/native-special-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[
 {id:'NDarlingtonElm',kind:'darlington',sign:1,phases:[0,3,0]},
 {id:'PDarlingtonElm',kind:'darlington',sign:-1,phases:[0,-3,0]},
 {id:'TunnelDiodeElm',kind:'tunnel',phases:[-.02,0,.1,.2,.37,.5]},
 ...['AMElm','FMElm'].flatMap(id=>[5e-6,2.5e-6].map(dt=>({id,kind:'modulated',dt,carrier:id==='AMElm'?1000:800,signal:40,amplitude:2,deviation:200})))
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
    const p=await s.csConstructPreview(c.id),d=c.kind==='darlington',m=c.kind==='modulated';
    const names=d?['BASE','COLLECTOR','EMITTER']:m?['OUT']:['OUT','REF'];
    if(p.posts!==names.length||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native pin geometry mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Missing native preview XML');
    doc.documentElement.setAttribute('ts',String(c.dt??25e-6));
    if(d&&Number(e.getAttribute('pnp'))!==c.sign)throw Error('Original Darlington polarity mismatch');
    if(m){for(const [k,v] of Object.entries({cf:c.carrier,sf:c.signal,mv:c.amplitude,...(c.id==='FMElm'?{dv:c.deviation}:{})}))e.setAttribute(k,String(v));}
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const res=(x,a,b,r)=>parts.push(add('r',x+' 224 '+(x+64)+' 224',0,'r="'+r+'"'),label(x,224,a),label(x+64,224,b));
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,names[i])));
    if(!m)parts.push(add('ExtVoltage','512 64 512 32',0,'wf="1" maxv="0" nm="DRIVE"'),label(512,64,'DRIVE'));
    if(d){
     parts.push(add('R','656 64 656 32',0,'wf="0" maxv="'+5*c.sign+'"'),label(656,64,'SUP'));
     res(512,'DRIVE','BASE',100000);res(656,'SUP','COLLECTOR',1000);res(800,'EMITTER','REF',1);
    }else if(m)res(512,'OUT','REF',1000);else res(512,'DRIVE','OUT',1);
    parts.push(add('g','960 400 960 416',0,''),label(960,400,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()===(d?'DarlingtonElm':c.id)),rs=es.filter(e=>e.getType()==='ResistorElm');
    const el=new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml').documentElement.querySelector(p.tag);
    if(!device||rs.length!==(d?3:1)||!el)throw Error('Native import mismatch');
    const params=Object.fromEntries([...el.attributes].map(a=>[a.name,a.value]));
    let index=0,start=s.getTime(),last=start;
    const state={rows:[],done:false,error:null,params,start};w.__special=state;
    if(!m)s.setExtVoltage('DRIVE',c.phases[0]);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime();if(t<=last)return;
      const previous=last;last=t;const v=n=>s.getNodeVoltage(n);
      if(!m&&t-start<.002)return;
      const row={index,t,previous,ref:v('REF'),currents:rs.map(r=>r.getCurrent())};
      if(d)Object.assign(row,{drive:v('DRIVE'),sup:v('SUP'),base:v('BASE'),collector:v('COLLECTOR'),emitter:v('EMITTER')});
      else Object.assign(row,{out:v('OUT'),deviceA:device.getCurrent(),deviceV:device.getVoltageDiff(),drive:m?0:v('DRIVE')});
      if(!Object.values(row).flat().every(Number.isFinite))throw Error('Nonfinite special device sample');
      state.rows.push(row);
      if(m){if(t-state.start>=.025)state.done=true;if(state.rows.length>15000)throw Error('Sample limit');return;}
      index++;if(index===c.phases.length){state.done=true;return;}start=t;s.setExtVoltage('DRIVE',c.phases[index]);
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__special?.done,null,{timeout:60000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__special;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   if(c.kind==='modulated'){
    const a=v.rows,par=v.params;let phaseCycles=0,priorTime=v.start,maxDiscrete=0,maxAnalytic=0,maxStep=0;
    for(const r of a){
     // doStep evaluates the source at the beginning of the accepted step.
     const dt=r.t-r.previous;
     maxStep=Math.max(maxStep,dt);
     if(dt<=0||dt>c.dt*1.001)throw Error('Unexpected modulation timestep');
     phaseCycles+=(r.previous-priorTime)*(c.carrier+c.deviation*Math.sin(2*Math.PI*c.signal*r.previous));
     priorTime=r.previous;
     const discrete=c.id==='AMElm'?amVoltage(r.previous,c):c.amplitude*Math.sin(2*Math.PI*phaseCycles);
     const analytic=c.id==='AMElm'?discrete:fmVoltage(r.previous,c);
     maxDiscrete=Math.max(maxDiscrete,Math.abs(r.out-discrete));maxAnalytic=Math.max(maxAnalytic,Math.abs(r.out-analytic));
    }
    const checks={coverage:a.length>=Math.floor(.025/c.dt)-2&&!v.error&&near(v.start,0,1e-12)&&a.at(-1)?.t>=.025-c.dt,
     params:Number(par.cf)===c.carrier&&Number(par.sf)===c.signal&&Number(par.mv)===c.amplitude&&(c.id==='AMElm'||Number(par.dv)===c.deviation),
     branch:a.every(r=>near(r.ref,0,1e-8)&&near(r.deviceV,r.out,1e-8)&&near(r.currents[0],r.out/1000,1e-8)),
     waveform:maxDiscrete<1e-6,analytic:maxAnalytic<.02,excitation:Math.max(...a.map(r=>r.out))>1.8&&Math.min(...a.map(r=>r.out))< -1.8,errors:errors.length===0};
    rows.push({...c,checks,evidence:{maxDiscreteResidualV:maxDiscrete,maxAnalyticResidualV:maxAnalytic,maxStep,samples:a.length},pass:Object.values(checks).every(Boolean)});
   }else{
    for(const a of v.rows){
     const phase=c.phases[a.index],checks={drive:near(a.drive,phase,.001),ground:near(a.ref,0,1e-8),errors:errors.length===0};
     let expected;
     if(c.kind==='darlington'){
      const [ib,ic,ie]=a.currents,sign=c.sign,vce=sign*(a.collector-a.emitter),vbe=sign*(a.base-a.emitter),on=a.index===1;
      Object.assign(checks,{polarity:Number(v.params.pnp)===sign,supply:near(a.sup,5*sign,.001),
       branches:near(ib,(a.drive-a.base)/100000,1e-8)&&near(ic,(a.sup-a.collector)/1000,1e-8)&&near(ie,a.emitter,1e-8),
       kcl:near(ie,ib+ic,1e-8),state:on?sign*ic>.003&&sign*ib>0&&sign*ic>100*sign*ib&&vce>=0&&vce<1.5&&vbe>.9&&vbe<1.7:Math.abs(ic)<1e-6&&Math.abs(ib)<1e-6&&vce>4.9});
      expected={on,vce,vbe,gain:on?ic/ib:null};
     }else{
      expected=tunnelLoadLine(phase);
      Object.assign(checks,{voltage:near(a.out,expected.voltage,1e-6),current:near(a.currents[0],expected.current,1e-7),
       law:near(a.deviceA,tunnelCurrent(a.out),1e-7),device:near(a.deviceV,a.out,1e-8)&&near(a.deviceA,a.currents[0],1e-7)});
     }
     rows.push({...c,phase:a.index,checks,expected,actual:a,pass:Object.values(checks).every(Boolean)&&!v.error});
    }
    if(v.error||v.rows.length!==c.phases.length||errors.length)rows.push({...c,pass:false,error:v.error??'Incomplete phases or browser errors',errors});
   }
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify({id:c.id,dt:c.dt,rows:rows.filter(r=>r.id===c.id&&(c.dt===undefined||r.dt===c.dt)).map(({checks,evidence,expected,actual,pass,error})=>({checks,evidence,expected,actual,pass,error}))}));
 }
}finally{
 const expected=16,pass=rows.length===expected&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-special-electrical.json',JSON.stringify({pass,expected,rows,blocked},null,2));await browser.close();
 console.log(JSON.stringify({expected,passed:rows.filter(r=>r.pass).length,failed:rows.filter(r=>!r.pass).length}));if(!pass)process.exitCode=1;
}
