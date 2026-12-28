// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {transformerReference,fitFundamental,phasorRatio,inductorBEStep} from '../web/native-magnetic-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[
 ...[.5,2].map(ratio=>({id:'TransformerElm',ratio,L:4,coupling:.99,frequency:100,load:1000,tapped:false})),
 {id:'TappedTransformerElm',ratio:2,L:4,coupling:.99,frequency:100,load:1000,tapped:true},
 ...[0,.1].map(Isat=>({id:'InductorElm',Isat,L:.1,R:10,voltage:5}))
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
    const p=await s.csConstructPreview(c.id),coil=c.id==='InductorElm';
    if(p.posts!==(coil?2:c.tapped?5:4)||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native magnetic pin geometry mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),elm=doc.documentElement.querySelector(p.tag);
    doc.documentElement.setAttribute('ts',coil?'0.00005':'0.000025');
    const attrs=coil?{l:c.L,ic:0,sr:0,isat:c.Isat,f:2}:{in:c.L,ra:c.ratio,co:c.coupling,isat:0,f:0};
    for(const [k,v] of Object.entries(attrs))elm.setAttribute(k,String(v));
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const resistor=(x,a,b,r)=>parts.push(add('r',x+' 224 '+(x+64)+' 224',0,'r="'+r+'"'),label(x,224,a),label(x+64,224,b));
    const names=coil?['COIL','REF']:c.tapped?['SUP','REF','OUT','REF','OUT2']:['SUP','OUT','REF','REF'];
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,names[i])));
    const source=coil?'wf="0" maxv="'+c.voltage+'"':'wf="1" fr="'+c.frequency+'" maxv="2"';
    parts.push(add('R','512 64 512 32',0,source),label(512,64,'SUP'));
    if(coil)resistor(512,'SUP','COIL',c.R);else{resistor(512,'OUT','REF',c.load);if(c.tapped)resistor(656,'OUT2','REF',c.load);}
    parts.push(add('g','960 400 960 416',0,''),label(960,400,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()===c.id),res=es.filter(e=>e.getType()==='ResistorElm');
    if(!device||res.length!==(c.tapped?2:1))throw Error('Native magnetic import mismatch');
    const start=s.getTime(),state={samples:[],last:-Infinity,done:false,error:null};w.__mag=state;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime()-start;if(t<=state.last)return;state.last=t;
      if(!coil&&t<.04)return;
      const v=n=>s.getNodeVoltage(n);
      const row=[t,v('SUP'),v(coil?'COIL':'OUT'),c.tapped?v('OUT2'):0,v('REF'),res[0].getCurrent(),c.tapped?res[1].getCurrent():0,coil?device.getCurrent():0];
      if(!row.every(Number.isFinite))throw Error('Nonfinite magnetic sample');
      state.samples.push(row);if(t>=(coil?.03:.06))state.done=true;if(state.samples.length>5000)throw Error('Sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__mag?.done,null,{timeout:45000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__mag;});
   const a=v.samples,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   const checks={coverage:a.length>=100&&!v.error,ground:a.every(r=>near(r[4],0,.001)),errors:errors.length===0};
   let evidence;
   if(c.id==='InductorElm'){
    let maxStepResidual=0,maxBranchResidual=0;const dtMax=50e-6;
    for(let i=1;i<a.length;i++){
     const [t,sup,coil,,,ir,,il]=a[i],dt=t-a[i-1][0];
     if(dt<=0||dt>dtMax*1.001)throw Error('Unexpected inductor step');
     const expected=inductorBEStep({...c,current:a[i-1][5],voltage:sup,dt});
     maxStepResidual=Math.max(maxStepResidual,Math.abs(ir-expected));
     maxBranchResidual=Math.max(maxBranchResidual,Math.abs(ir-il),Math.abs(ir-(sup-coil)/c.R));
    }
    const end=a.at(-1),first=a[0];
    Object.assign(checks,{supply:a.every(r=>near(r[1],5,.001)),branch:maxBranchResidual<1e-7,step:maxStepResidual<1e-7,excited:end[5]>.4&&end[5]<=.50001&&first[5]<.01, saturation:c.Isat===0||end[5]>.49});
    evidence={maxStepResidualA:maxStepResidual,maxBranchResidualA:maxBranchResidual,endCurrentA:end[5]};
   }else{
    const expected=transformerReference(c),input=fitFundamental(a,c.frequency,1),out=fitFundamental(a,c.frequency,2),h=phasorRatio(input,out);
    const other=c.tapped?phasorRatio(input,fitFundamental(a,c.frequency,3)):null;
    Object.assign(checks,{supply:near(input.amplitude,2,.002)&&input.maxResidual<.002,ratio:near(h.real,expected.real,.003)&&near(h.imag,expected.imag,.003),waveform:out.maxResidual<.003,
     branch:a.every(r=>near(r[5],r[2]/c.load,1e-7)&&(!c.tapped||near(r[6],r[3]/c.load,1e-7))),tap:!other||near(other.real,-expected.real,.003)&&near(other.imag,-expected.imag,.003)});
    evidence={expected,actual:h,other,inputAmplitude:input.amplitude,outputAmplitude:out.amplitude};
   }
   rows.push({...c,checks,evidence,samples:a.length,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-magnetic-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
