// SPDX-License-Identifier: GPL-2.0-or-later
// Native multi-throw switch, ideal current source, fuse and varactor acceptance.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[
 ...[0,1,2].map(position=>({id:'Switch2Elm',position,attrs:{f:1,th:2,p:position,r:10},dt:25e-6})),
 ...[-.002,.002].map(current=>({id:'CurrentElm',current,attrs:{cu:current,mv:0},dt:25e-6})),
 ...[.1,5].map(supply=>({id:'FuseElm',supply,attrs:{re:10,i2:.001,he:0,bl:false},dt:25e-6})),
 ...[-1,-4].map(bias=>({id:'VaractorElm',bias,attrs:{mo:'default',ba:100e-9,ca:0},dt:10e-6}))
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
    const p=await s.csConstructPreview(c.id),sw=c.id==='Switch2Elm',src=c.id==='CurrentElm',fuse=c.id==='FuseElm',varactor=c.id==='VaractorElm';
    if(p.posts!==(sw?3:2)||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native pin geometry mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    doc.documentElement.setAttribute('ts',String(c.dt));
    for(const [k,v] of Object.entries(c.attrs))e.setAttribute(k,String(v));
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const res=(x,a,b,r)=>parts.push(add('r',x+' 224 '+(x+64)+' 224',0,'r="'+r+'"'),label(x,224,a),label(x+64,224,b));
    const names=sw?['SUP','OUT','OUT2']:src?['REF','OUT']:varactor?['SUP','REF']:['SUP','OUT'];
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,names[i])));
    if(!src){
     const attrs=varactor?'wf="1" fr="100" maxv="0.2" bias="'+c.bias+'"':'wf="0" maxv="'+(fuse?c.supply:5)+'"';
     parts.push(add('R','512 64 512 32',0,attrs),label(512,64,'SUP'));
    }
    if(!varactor)res(512,'OUT','REF',fuse?10:1000);
    if(sw)res(656,'OUT2','REF',2000);
    parts.push(add('g','960 400 960 416',0,''),label(960,400,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()===c.id),resistors=es.filter(e=>e.getType()==='ResistorElm');
    if(!device||resistors.length!==(sw?2:varactor?0:1))throw Error('Native fixture import mismatch');
    const start=s.getTime(),state={samples:[],last:-Infinity,done:false,error:null,params:null};w.__component=state;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime()-start;if(t<=state.last)return;state.last=t;
      const v=n=>s.getNodeVoltage(n);
      const row=[t,src?0:v('SUP'),varactor?0:v('OUT'),sw?v('OUT2'):0,v('REF'),device.getCurrent(),device.getVoltageDiff(),resistors[0]?.getCurrent()??0,resistors[1]?.getCurrent()??0];
      if(!row.every(Number.isFinite))throw Error('Nonfinite component reading');
      state.samples.push(row);
      if(t>=(fuse?.04:varactor?.03:.003)){
       const el=new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml').documentElement.querySelector(p.tag);
       state.params=Object.fromEntries([...el.attributes].map(a=>[a.name,a.value]));state.done=true;
      }
      if(state.samples.length>6000)throw Error('Sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__component?.done,null,{timeout:60000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__component;});
   const a=v.samples,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t,params=v.params??{};
   const checks={coverage:a.length>=100&&!v.error,ground:a.every(r=>near(r[4],0,1e-8)),errors:errors.length===0};
   let evidence;
   if(c.id==='Switch2Elm'){
    const o1=c.position===0?5*1000/1010:0,o2=c.position===1?5*2000/2010:0;
    Object.assign(checks,{params:Number(params.th)===2&&Number(params.p??0)===c.position&&(Number(params.f)&1)===1&&Number(params.r)===10,
     states:a.every(r=>near(r[1],5,.001)&&near(r[2],o1,.001)&&near(r[3],o2,.001)&&near(r[7],o1/1000,1e-8)&&near(r[8],o2/2000,1e-8)&&near(r[5],r[7]+r[8],1e-8))});
    evidence={expected:[o1,o2],actual:a.at(-1)?.slice(2,4)};
   }else if(c.id==='CurrentElm'){
    Object.assign(checks,{params:Number(params.cu)===c.current&&Number(params.mv??0)===0,
     states:a.every(r=>near(r[2],1000*c.current,.001)&&near(r[5],c.current,1e-8)&&near(r[7],c.current,1e-8))});
    evidence={expectedA:c.current,actualA:a.at(-1)?.[7],voltage:a.at(-1)?.[2]};
   }else if(c.id==='FuseElm'){
    const on=c.supply/20,off=c.supply/(1e9+10),blow=c.supply===5;
    const transition=a.find(r=>Math.abs(r[7])<on/2),expectedTime=.001/(on*on-.001/3);
    const last=a.at(-1);
    Object.assign(checks,{params:Number(params.re)===10&&Number(params.i2)===.001,
     source:a.every(r=>near(r[1],c.supply,.001)),branch:a.every(r=>near(r[7],r[2]/10,1e-8)&&near(r[5],r[7],1e-8)),
     initial:near(a[0]?.[7],on,1e-8),final:near(last?.[7],blow?off:on,1e-8),
     state:(params.bl==='true'||params.bl==='1')===blow,
     transition:blow?!!transition&&near(transition[0],expectedTime,3*c.dt)&&a.filter(r=>r[0]>=transition[0]).every(r=>near(r[7],off,1e-8)):!transition});
    evidence={onA:on,offA:off,expectedTripS:blow?expectedTime:null,actualTripS:transition?.[0]??null,finalA:last?.[7]};
   }else{
    // Native trapezoidal companion uses previous accepted voltage to select C.
    const Is=1.7143528192808883e-7,vt=2*.025865,vd=vt*Math.log1p(1/Is);
    const ic=r=>r[5]-Is*Math.expm1(r[6]/vt);
    let residual=0,lo=Infinity,hi=-Infinity;
    for(let i=1;i<a.length;i++){
     const p=a[i-1],r=a[i],dt=r[0]-p[0];if(r[0]<.01)continue;
     const C=100e-9/Math.sqrt(1-p[6]/vd);
     residual=Math.max(residual,Math.abs(ic(r)+ic(p)-2*C*(r[6]-p[6])/dt));
     lo=Math.min(lo,ic(r));hi=Math.max(hi,ic(r));
    }
    const settled=a.filter(r=>r[0]>=.01),peak=Math.max(...settled.map(r=>r[1])),min=Math.min(...settled.map(r=>r[1]));
    Object.assign(checks,{params:params.mo==='default'&&near(Number(params.ba),100e-9,1e-18),
     excitation:near(peak,c.bias+.2,.001)&&near(min,c.bias-.2,.001)&&settled.every(r=>near(r[1],r[6],1e-8)),
     companion:residual<1e-8,nonzero:hi>1e-6&&lo< -1e-6});
    evidence={maxCompanionResidualA:residual,peakToPeakA:hi-lo,nominalC:100e-9/Math.sqrt(1-c.bias/vd)};
   }
   rows.push({...c,checks,evidence,samples:a.length,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-switch-source-protection.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
