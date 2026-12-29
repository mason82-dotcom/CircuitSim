// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {UJT,ujtInterbase,ujtJunctionVoltage,ujtCutoffCurrent} from '../web/native-ujt-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[5,10].flatMap(vbb=>[5e-6,10e-6].map(dt=>({id:'UnijunctionElm',vbb,dt,re:1000,rb:100,phases:[0,.5,12,0]})));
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
    const p=await s.csConstructPreview(c.id);
    if(p.posts!==3||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native UJT geometry mismatch');
    const parse=x=>new w.DOMParser().parseFromString(x,'application/xml'),doc=parse(p.xml),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Missing native UJT XML');
    doc.documentElement.setAttribute('ts',String(c.dt));
    const label=(x,y,nm)=>'<ln x="'+[x,y,x+32,y].join(' ')+'" f="0" te="'+nm+'"/>';
    const parts=[];
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,['E','B1','B2'][i])));
    parts.push('<ExtVoltage x="512 64 512 32" f="0" wf="1" maxv="0" nm="DRIVE"/>',label(512,64,'DRIVE'),'<R x="704 64 704 32" f="0" wf="0" maxv="'+c.vbb+'"/>',label(704,64,'SUP'));
    for(const [i,[a,b,r]] of [['DRIVE','E',c.re],['B1','REF',c.rb],['SUP','B2',c.rb]].entries()){
     const x=512+i*176;parts.push('<r x="'+x+' 224 '+(x+64)+' 224" f="0" r="'+r+'"/>',label(x,224,a),label(x+64,224,b));
    }
    parts.push('<g x="960 400 960 416" f="0"/>',label(960,400,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),dut=es.find(x=>x.getType()===c.id),rs=es.filter(x=>x.getType()==='ResistorElm');
    if(!dut||rs.length!==3||dut.getPostCount()!==3)throw Error('Native UJT import mismatch');
    const state={rows:[],done:false,error:null,steps:0};w.__ujt=state;
    let index=0,start=s.getTime(),last=start,maxStep=0;
    s.setExtVoltage('DRIVE',c.phases[0]);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime();if(t<=last)return;maxStep=Math.max(maxStep,t-last);last=t;state.steps++;
      if(t-start<.002)return;
      const v=n=>s.getNodeVoltage(n),z={index,t,maxStep,drive:v('DRIVE'),sup:v('SUP'),e:v('E'),b1:v('B1'),b2:v('B2'),ref:v('REF'),ie:rs[0].getCurrent(),ib1:rs[1].getCurrent(),ib2:rs[2].getCurrent(),native:[0,1,2].map(i=>dut.getVoltage(i))};
      if(!Object.values(z).flat().every(Number.isFinite))throw Error('Nonfinite UJT sample');
      state.rows.push(z);index++;maxStep=0;
      if(index===c.phases.length){state.done=true;return;}start=t;s.setExtVoltage('DRIVE',c.phases[index]);
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__ujt?.done,null,{timeout:60000});
   const state=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__ujt;});
   const a=state.rows,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   const cutoff=ujtCutoffCurrent(c.vbb,2*c.rb);
   const measurements=a.map(z=>{
    const j=z.b2-UJT.rb2*z.ib2,lower=z.b1+UJT.rb1Series*z.ib1,on=z.index===2;
    const checks={source:near(z.drive,c.phases[z.index],1e-6)&&near(z.sup,c.vbb,1e-6)&&near(z.ref,0,1e-8),pins:[z.e,z.b1,z.b2].every((v,i)=>near(v,z.native[i],1e-8)),branch:near(z.ie,(z.drive-z.e)/c.re,1e-8)&&near(z.ib1,z.b1/c.rb,1e-8)&&near(z.ib2,(z.sup-z.b2)/c.rb,1e-8),kcl:near(z.ie+z.ib2,z.ib1,1e-7),step:z.maxStep<=c.dt*1.001,
     cutoff:on?true:Math.abs(z.ie)<1e-6&&near(z.ib2,cutoff,2e-6)&&near(z.ib1,cutoff,2e-6),
     conduction:on?z.ie>.001&&z.ib1>cutoff&&z.e>z.b1&&z.e<z.drive&&j>lower: true};
    // At a settled DC point the emitter diode is in series with the
    // ideal sensing source; the internal voltage is reconstructed from B2.
    if(on)checks.diode=near(z.e-j,ujtJunctionVoltage(z.ie),.02);
    return {phase:c.phases[z.index],actual:z,junction:j,lowerBase:lower,checks};
   });
   const checks={errors:errors.length===0&&!state.error,coverage:a.length===c.phases.length,phases:measurements.every(m=>Object.values(m.checks).every(Boolean))};
   rows.push({...c,checks,evidence:{cutoffCurrentA:cutoff,standOffRatio:ujtInterbase().eta,steps:state.steps,measurements},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-ujt-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
