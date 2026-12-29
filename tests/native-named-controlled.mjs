// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const functions=[
 {name:'linear',expr:'2*v(in)',calc:(v,i)=>2*v},
 {name:'square',expr:'0.5*v(in)*v(in)',calc:(v,i)=>.5*v*v},
 {name:'clamped',expr:'min(3,max(-3,v(in)))',calc:(v,i)=>Math.min(3,Math.max(-3,v))},
 {name:'current-reference',expr:'1000*i(sense)',calc:(v,i)=>1000*i}
];
const cases=['ControlledVoltageElm','ControlledCurrentElm'].flatMap(id=>functions.map(fn=>({id,name:fn.name,expr:id==='ControlledCurrentElm'?'0.001*('+fn.expr+')':fn.expr,fn,load:1000,rs:1000,phases:[0,-4,-1,0,1,4,0]})));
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
    const p=await s.csConstructPreview(c.id),meter=await s.csConstructPreview('AmmeterElm');
    if(p.posts!==2||meter.posts!==2)throw Error('Native controlled source geometry mismatch');
    const parse=x=>new w.DOMParser().parseFromString(x,'application/xml'),doc=parse(p.xml),e=doc.documentElement.querySelector(p.tag),m=parse(meter.xml).documentElement.querySelector(meter.tag);
    if(!e||!m)throw Error('Missing native fixture XML');
    doc.documentElement.setAttribute('ts','0.000025');
    e.setAttribute('ex',c.expr);m.setAttribute('x','704 128 768 128');m.setAttribute('lb','sense');
    doc.documentElement.appendChild(doc.importNode(m,true));
    const label=(x,y,nm)=>'<ln x="'+[x,y,x+32,y].join(' ')+'" f="0" te="'+nm+'"/>';
    const parts=[label(p.coordinates[0].x,p.coordinates[0].y,'ref'),label(p.coordinates[1].x,p.coordinates[1].y,'out'),'<ExtVoltage x="512 64 512 32" f="0" wf="1" maxv="0" nm="DRIVE"/>',label(512,64,'in'),
     '<r x="512 128 576 128" f="0" r="'+c.rs+'"/>',label(512,128,'in'),label(576,128,'mid'),label(704,128,'mid'),label(768,128,'ref'),
     '<r x="512 256 576 256" f="0" r="'+c.load+'"/>',label(512,256,'out'),label(576,256,'ref'),'<g x="960 400 960 416" f="0"/>',label(960,400,'ref')];
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),dut=es.find(x=>x.getType()===c.id),ammeter=es.find(x=>x.getType()==='AmmeterElm'),rs=es.filter(x=>x.getType()==='ResistorElm');
    if(!dut||!ammeter||rs.length!==2)throw Error('Native named source import mismatch');
    const saved=parse(s.exportCircuit()).documentElement,params={expression:saved.querySelector(p.tag)?.getAttribute('ex'),label:saved.querySelector(meter.tag)?.getAttribute('lb')};
    const state={rows:[],done:false,error:null,params};w.__namedSource=state;
    let index=0,steps=0,last=s.getTime(),prev=null;
    s.setExtVoltage('DRIVE',c.phases[index]);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime();if(t<=last)return;last=t;steps++;
      if(steps<15)return;
      const v=n=>s.getNodeVoltage(n),z={index,t,input:v('in'),mid:v('mid'),out:v('out'),ref:v('ref'),sense:ammeter.getCurrent(),inputCurrent:rs[0].getCurrent(),loadCurrent:rs[1].getCurrent(),sourceCurrent:dut.getCurrent(),sourceVoltage:dut.getVoltageDiff()};
      if(!Object.values(z).every(Number.isFinite))throw Error('Nonfinite named source sample');
      if(steps===15){prev=z;return;}
      z.stable=!!prev&&Math.abs(z.out-prev.out)<1e-7&&Math.abs(z.loadCurrent-prev.loadCurrent)<1e-9;
      state.rows.push(z);index++;steps=0;prev=null;
      if(index===c.phases.length){state.done=true;return;}s.setExtVoltage('DRIVE',c.phases[index]);
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },{id:c.id,expr:c.expr,phases:c.phases,rs:c.rs,load:c.load});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__namedSource?.done,null,{timeout:60000});
   const state=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__namedSource;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   // The ammeter voltage-source convention can be opposite to its drawn
   // branch orientation. Require a consistent polarity and independent
   // magnitude/KCL check at every nonzero excitation.
   const nonzero=state.rows.filter(z=>Math.abs(z.inputCurrent)>1e-7);
   const senseSign=nonzero.length?Math.sign(nonzero[0].sense/nonzero[0].inputCurrent):0;
   const measurements=state.rows.map(z=>{
    const ctrl=c.fn.calc(c.phases[z.index],senseSign*c.phases[z.index]/c.rs),expected=c.id==='ControlledVoltageElm'?ctrl:ctrl*.001*c.load;
    const checks={input:near(z.input,c.phases[z.index],1e-6)&&near(z.mid,0,1e-8)&&near(z.ref,0,1e-8),
     sense:Math.abs(senseSign)===1&&near(z.inputCurrent,z.input/c.rs,1e-8)&&near(z.sense,senseSign*z.inputCurrent,1e-8),
     transfer:near(z.out,expected,1e-6),load:near(z.loadCurrent,z.out/c.load,1e-8),
     source:near(z.sourceVoltage,z.out-z.ref,1e-8)&&near(Math.abs(z.sourceCurrent),Math.abs(z.loadCurrent),1e-8),stable:z.stable};
    return {expected,actual:z,checks};
   });
   const checks={errors:errors.length===0&&!state.error,coverage:state.rows.length===c.phases.length,params:state.params.expression===c.expr&&state.params.label==='sense',transfer:measurements.every(m=>Object.values(m.checks).every(Boolean))};
   rows.push({id:c.id,name:c.name,expression:c.expr,checks,evidence:{senseSign,measurements},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({id:c.id,name:c.name,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-named-controlled.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
