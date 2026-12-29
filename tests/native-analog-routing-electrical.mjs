// SPDX-License-Identifier: GPL-2.0-or-later
// Native analog routing with finite on/off resistance and actual branch loading.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const ron=20,roff=10000,sourceR=100,loads=[1000,2000],muxSupply=[-3,1,2.5,5],bias=-2;
const cases=[
 ...[false,true].flatMap(pulldown=>[false,true].map(invert=>({id:'AnalogSwitch2Elm',pulldown,invert,phases:[[0],[5],[2.5],[0]]}))),
 ...[false,true].map(pulldown=>({id:'AnalogMuxElm',pulldown,phases:[[0,0],[5,0],[5,5],[0,5],[2.5,5],[0,0]]})),
 ...[0,10000].map(ground=>({id:'TriStateElm',ground,phases:[[0,0],[5,0],[5,5],[0,5],[2.5,5],[5,2.5],[5,0],[0,0]]}))
];
const parallel=(a,b)=>a*b/(a+b);
function reference(c,phase){
 if(c.id==='AnalogSwitch2Elm'){
  const open=(phase[0]<2.5)!==c.invert,selected=open?1:0;
  const path=loads.map((r,i)=>i===selected?ron:c.pulldown?Infinity:roff);
  const effective=loads.map(r=>c.pulldown?parallel(r,roff):r);
  const conductance=path.reduce((s,p,i)=>s+1/(p+effective[i]),0);
  const common=5/(1+sourceR*conductance),out=path.map((p,i)=>Number.isFinite(p)?common*effective[i]/(p+effective[i]):0);
  return {nodes:[common,...out],currents:[(5-common)/sourceR,...out.map((x,i)=>x/loads[i])],selected,deviceA:(common-out[selected])/ron};
 }
 if(c.id==='AnalogMuxElm'){
  const selected=Number(phase[0]>2.5)+2*Number(phase[1]>2.5);
  const path=muxSupply.map((_,i)=>i===selected?ron:c.pulldown?Infinity:roff);
  const g=path.map(p=>1/(p+sourceR));
  const out=muxSupply.reduce((s,v,i)=>s+v*g[i],0)/(1/1000+g.reduce((a,b)=>a+b,0));
  const current=muxSupply.map((v,i)=>c.pulldown&&i!==selected?v/(sourceR+roff):(v-out)*g[i]);
  return {nodes:[...muxSupply.map((v,i)=>v-sourceR*current[i]),out],currents:[...current,out/1000],selected};
 }
 const resistance=phase[1]<2.5?roff:ron,drive=phase[0]>2.5?5:0;
 const out=(drive/resistance+bias/1000)/(1/resistance+1/1000+(c.ground?1/c.ground:0));
 return {nodes:[out],currents:[(out-bias)/1000],deviceA:(out-bias)/1000};
}
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csConstructPreview==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,{c,ron,roff,sourceR,loads,muxSupply,bias})=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);
    const p=await s.csConstructPreview(c.id),sw=c.id==='AnalogSwitch2Elm',mux=c.id==='AnalogMuxElm';
    const names=sw?['COM','O0','O1','C0']:mux?['I0','I1','I2','I3','C0','C1','OUT']:['C0','OUT','C1'];
    if(p.posts!==names.length||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native analog routing pin mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Missing native preview XML');
    doc.documentElement.setAttribute('ts','0.000025');
    const flags=Number(e.getAttribute('f')??0);
    const attrs=sw?{f:(flags&~3)|Number(c.invert)|2*Number(c.pulldown),ron,roff,th:2.5}:mux?{f:(flags&~2)|2*Number(c.pulldown),sb:2,ron,rof:roff,thr:2.5}:{ron,roff,rog:c.ground,hi:5,bw:1};
    for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const rail=(x,n,v)=>parts.push(add('R',x+' 64 '+x+' 32',0,'wf="0" maxv="'+v+'"'),label(x,64,n));
    const input=(x,n)=>parts.push(add('ExtVoltage',x+' 176 '+x+' 144',0,'wf="1" maxv="0" nm="'+n+'"'),label(x,176,n));
    const resistor=(x,a,b,r)=>parts.push(add('r',x+' 400 '+(x+64)+' 400',0,'r="'+r+'"'),label(x,400,a),label(x+64,400,b));
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,names[i])));
    input(800,'C0');if(!sw)input(944,'C1');
    const sources=sw?[5]:mux?muxSupply:[bias];
    sources.forEach((v,i)=>rail(800+i*144,'S'+i,v));
    if(sw){resistor(800,'S0','COM',sourceR);loads.forEach((r,i)=>resistor(944+i*144,'O'+i,'REF',r));}
    else if(mux){sources.forEach((_,i)=>resistor(800+i*144,'S'+i,'I'+i,sourceR));resistor(1376,'OUT','REF',1000);}
    else resistor(800,'OUT','S0',1000);
    parts.push(add('g','704 640 704 656',0,''),label(704,640,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()===c.id),res=es.filter(e=>e.getType()==='ResistorElm');
    const el=new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml').documentElement.querySelector(p.tag);
    if(!device||res.length!==(sw?3:mux?5:1)||!el)throw Error('Native analog routing import mismatch');
    const params=Object.fromEntries([...el.attributes].map(a=>[a.name,a.value]));
    let index=0,accepted=0,last=s.getTime(),previous=null;
    const state={rows:[],done:false,error:null,params};w.__analogRoute=state;
    const drive=()=>c.phases[index].forEach((v,i)=>s.setExtVoltage('C'+i,v));
    drive();
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime();if(t<=last)return;last=t;accepted++;
      if(accepted<7)return;
      const v=n=>s.getNodeVoltage(n);
      const row={index,t,ref:v('REF'),control:c.phases[index].map((_,i)=>v('C'+i)),sup:sources.map((_,i)=>v('S'+i)),nodes:(sw?['COM','O0','O1']:mux?['I0','I1','I2','I3','OUT']:['OUT']).map(v),currents:res.map(e=>e.getCurrent()),device:sw||!mux?device.getCurrent():0};
      if(!Object.values(row).flat().every(Number.isFinite))throw Error('Nonfinite routing sample');
      if(accepted===7){previous=row;return;}
      row.stable=!!previous&&['nodes','control','currents'].every(k=>row[k].every((x,i)=>Math.abs(x-previous[k][i])<(k==='currents'?1e-8:1e-6)));
      state.rows.push(row);index++;accepted=0;previous=null;
      if(index===c.phases.length){state.done=true;return;}drive();
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },{c,ron,roff,sourceR,loads,muxSupply,bias});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__analogRoute?.done,null,{timeout:45000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__analogRoute;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   const sw=c.id==='AnalogSwitch2Elm',mux=c.id==='AnalogMuxElm',p=v.params,flags=Number(p.f??0);
   const params=Number(p.ron)===ron&&Number(p[mux?'rof':'roff'])===roff&&(sw?Number(p.th)===2.5&&(flags&3)===(Number(c.invert)+2*Number(c.pulldown)):mux?Number(p.sb)===2&&Number(p.thr)===2.5&&Boolean(flags&2)===c.pulldown:Number(p.rog??0)===c.ground&&Number(p.hi)===5&&Number(p.bw??1)===1);
   for(const a of v.rows){
    const phase=c.phases[a.index],expected=reference(c,phase),supply=sw?[5]:mux?muxSupply:[bias];
    const checks={params,stable:a.stable===true,ref:near(a.ref,0,1e-8),controls:a.control.every((x,i)=>near(x,phase[i],1e-8)),supplies:a.sup.every((x,i)=>near(x,supply[i],1e-8)),
     nodes:a.nodes.every((x,i)=>near(x,expected.nodes[i],1e-6)),currents:a.currents.every((x,i)=>near(x,expected.currents[i],1e-8)),
     device:mux||near(a.device,expected.deviceA,1e-8)};
    rows.push({id:c.id,pulldown:c.pulldown,invert:c.invert,ground:c.ground,phase:a.index,inputs:phase,expected,actual:a,checks,pass:Object.values(checks).every(Boolean)&&!v.error&&errors.length===0});
   }
   if(v.error||v.rows.length!==c.phases.length||errors.length)rows.push({id:c.id,pass:false,error:v.error??'Incomplete phases or browser errors',errors});
  }catch(e){rows.push({id:c.id,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
 }
}finally{
 const expected=cases.reduce((a,c)=>a+c.phases.length,0),pass=rows.length===expected&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-analog-routing-electrical.json',JSON.stringify({pass,expected,rows,blocked},null,2));
 for(const id of [...new Set(cases.map(c=>c.id))])console.log(JSON.stringify({id,passed:rows.filter(r=>r.id===id&&r.pass).length,failed:rows.filter(r=>r.id===id&&!r.pass)}));
 await browser.close();if(!pass)process.exitCode=1;
}
