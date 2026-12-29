// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {loadedDivider} from '../web/native-subcircuit-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),rows=[],blocked=[];
const cases=['flat','nested-top','nested-embedded','nested-two-level'].map(kind=>({id:'SubcircuitElm',kind,series:1000,shunt:2000,loads:[1000,3300],phases:[[0,0],[5,-3],[-2,4],[0,0]]}));
async function newPage(){
 const context=await browser.newContext({serviceWorkers:'block'}),page=await context.newPage(),errors=[];
 await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
 await page.goto(base+'/circuitjs.html?uitest');
 await page.waitForFunction(()=>window.__app&&typeof window.CircuitJS1?.csConstructPreview==='function');
 return {context,page,errors};
}
async function createFixture(page,c){
 return page.evaluate(async c=>{
  const w=window,s=w.CircuitJS1;s.setSimRunning(false);
  const p=await s.csConstructPreview('SubcircuitElm'),doc=new DOMParser().parseFromString(p.xml,'application/xml'),root=doc.documentElement;
  while(root.firstChild)root.removeChild(root.firstChild);
  root.setAttribute('ts','0.000025');
  const elm=(parent,tag,attrs)=>{const e=doc.createElement(tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));parent.appendChild(e);return e;};
  const ext=(parent,name,node,pos,side)=>elm(parent,'ext',{nm:name,nd:node,ps:pos,sd:side});
  const def=(parent,name,ports)=>{const m=elm(parent,'ccm',{nm:name,f:1,sx:2,sy:2,bcs:1});ports.forEach(p=>ext(m,...p));return m;};
  const ports=[['IN',1,0,2],['OUT',2,0,3],['REF',3,1,2]];
  const inner=parent=>{const m=def(parent,'CS_SERIES',[['A',1,0,2],['B',2,0,3]]);elm(m,'r',{nn:'1 2',f:0,r:c.series});return m;};
  if(c.kind==='nested-top')inner(root);
  let name='CS_DIV',parent=root;
  if(c.kind==='nested-two-level'){parent=def(root,'CS_WRAP',ports);name='CS_WRAP';}
  const divider=def(parent,'CS_DIV',ports);
  if(c.kind==='nested-embedded'||c.kind==='nested-two-level')inner(divider);
  if(c.kind==='flat')elm(divider,'r',{nn:'1 2',f:0,r:c.series});
  else elm(divider,'cc',{nn:'1 2',f:0,mo:'CS_SERIES'});
  elm(divider,'r',{nn:'2 3',f:0,r:c.shunt});
  if(c.kind==='nested-two-level')elm(parent,'cc',{nn:'1 2 3',f:0,mo:'CS_DIV'});
  for(let i=0;i<2;i++)elm(root,'cc',{x:(96+i*256)+' 96 '+(160+i*256)+' 96',f:0,mo:name});
  const serialize=()=>new XMLSerializer().serializeToString(doc);
  // Import model-only fixture while stopped to obtain native pin positions.
  await s.importCircuit(serialize(),false);
  const native=w.__app.elmList.filter(x=>x.getClassName()==='SubcircuitElm');
  if(native.length!==2||native.some(x=>x.getPostCount()!==3))throw Error('Native subcircuit geometry mismatch');
  const coordinates=native.map(x=>[0,1,2].map(j=>{const p=x.getPost(j);return {x:p.x,y:p.y};}));
  if(new Set(coordinates.flat().map(p=>p.x+','+p.y)).size!==6)throw Error('Overlapping native fixture pins');
  const label=(x,y,nm)=>elm(root,'ln',{x:[x,y,x+32,y].join(' '),f:0,te:nm});
  coordinates.forEach((pins,i)=>pins.forEach(({x,y},j)=>label(x,y,['IN'+i,'OUT'+i,'REF'][j])));
  for(let i=0;i<2;i++){
   const x=640+i*240;
   elm(root,'ExtVoltage',{x:x+' 64 '+x+' 32',f:0,wf:1,maxv:0,nm:'DRIVE'+i});label(x,64,'SRC'+i);
   // A zero-resistance voltage source is not required as an ammeter:
   // independently measure branch current across a small known series resistor.
   elm(root,'r',{x:x+' 224 '+(x+64)+' 224',f:0,r:10});label(x,224,'SRC'+i);label(x+64,224,'IN'+i);
   elm(root,'r',{x:x+' 400 '+(x+64)+' 400',f:0,r:c.loads[i]});label(x,400,'OUT'+i);label(x+64,400,'REF');
  }
  elm(root,'g',{x:'1200 640 1200 656',f:0});label(1200,640,'REF');
  return serialize();
 },c);
}
async function runFixture(page,xml,c){
 await page.evaluate(async({xml,c})=>{
  const w=window,s=w.CircuitJS1;s.setSimRunning(false);await s.importCircuit(xml,false);
  const native=w.__app.elmList.filter(x=>x.getClassName()==='SubcircuitElm'),es=s.getElements(),rs=es.filter(x=>x.getType()==='ResistorElm');
  if(native.length!==2||rs.length!==4||native.some(x=>x.getPostCount()!==3))throw Error('Native subcircuit import mismatch');
  const inspect=x=>({type:x.getClassName(),model:x.modelName??null,resistance:x.getClassName()==='ResistorElm'?x.resistance:null,children:(x.compElmList??[]).map(inspect)});
  const hierarchy=native.map(inspect),independent=native[0]!==native[1]&&native[0].compElmList!==native[1].compElmList;
  const state={rows:[],done:false,error:null,hierarchy,independent,snapshot:null};w.__subcircuitCheck=state;
  let index=0,steps=0,last=s.getTime(),prev=null;
  const drive=i=>c.phases[i].forEach((v,j)=>s.setExtVoltage('DRIVE'+j,v));
  drive(0);
  s.ontimestep=()=>{
   if(state.done)return;
   try{
    const t=s.getTime();if(t<=last)return;last=t;steps++;if(steps<15)return;
    const v=n=>s.getNodeVoltage(n);
    const z={index,t,ref:v('REF'),source:[0,1].map(i=>v('SRC'+i)),input:[0,1].map(i=>v('IN'+i)),output:[0,1].map(i=>v('OUT'+i)),branch:rs.map(x=>x.getCurrent()),currents:native.map(x=>[0,1,2].map(j=>x.getCurrentIntoNode(j)))};
    if(![z.index,z.t,z.ref,...z.source,...z.input,...z.output,...z.branch,...z.currents.flat()].every(Number.isFinite))throw Error('Nonfinite subcircuit sample');
    if(steps===15){prev=z;return;}
    z.stable=!!prev&&z.output.every((x,j)=>Math.abs(x-prev.output[j])<1e-8);
    state.rows.push(z);index++;steps=0;prev=null;
    if(index===c.phases.length){state.snapshot=s.exportCircuit();state.done=true;return;}drive(index);
   }catch(e){state.error=String(e.message??e);state.done=true;}
  };s.setSimRunning(true);
 },{xml,c});
 await page.waitForFunction(()=>window.__subcircuitCheck?.done,null,{timeout:60000});
 return page.evaluate(()=>{
  const s=window.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;
  const q=window.__subcircuitCheck;
  if(q.snapshot){
   const d=new DOMParser().parseFromString(q.snapshot,'application/xml'),root=d.documentElement;
   q.models=[...root.querySelectorAll('ccm')].map(e=>({name:e.getAttribute('nm'),ports:[...e.children].filter(x=>x.tagName==='ext').map(x=>[x.getAttribute('nm'),x.getAttribute('nd')]),children:[...e.children].filter(x=>x.tagName==='cc').map(x=>x.getAttribute('mo'))}));
   q.instances=[...root.children].filter(x=>x.tagName==='cc').map(x=>x.getAttribute('mo'));
  }
  return q;
 });
}
function evaluate(c,state,errors){
 const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
 const expectedNames=c.kind==='flat'?['CS_DIV']:c.kind==='nested-two-level'?['CS_WRAP','CS_DIV','CS_SERIES']:['CS_DIV','CS_SERIES'];
 const modelNames=new Set((state.models??[]).map(m=>m.name));
 const hierarchy=state.hierarchy??[],leaves=x=>x.type==='ResistorElm'?[x.resistance]:(x.children??[]).flatMap(leaves);
 const shape=x=>{
  if(x.type!=='SubcircuitElm'||x.model!==expectedNames[0])return false;
  const tree=y=>[y.model,...(y.children??[]).filter(z=>z.type==='SubcircuitElm').flatMap(tree)];
  return JSON.stringify(tree(x))===JSON.stringify(expectedNames)&&JSON.stringify(leaves(x).sort((a,b)=>a-b))===JSON.stringify([c.series,c.shunt]);
 };
 const measurements=state.rows.map(z=>{
  const p=c.phases[z.index],expected=p.map((v,i)=>loadedDivider(v,c.series+10,c.shunt,c.loads[i]));
  const checks=expected.map((x,i)=>{
   const ip=z.branch[2*i],il=z.branch[2*i+1],curr=z.currents[i];
   // CompositeElm.getCurrentIntoNode is current supplied by the device
   // into the external node, opposite the input branch orientation.
   return {source:near(z.source[i],p[i],1e-8),input:near(z.input[i],p[i]-10*x.inputCurrent,1e-7),output:near(z.output[i],x.output,1e-7),inputCurrent:near(ip,x.inputCurrent,1e-8),loadCurrent:near(il,x.loadCurrent,1e-8),externalKcl:near(curr[0],-ip,1e-8)&&near(curr[1],il,1e-8)&&near(curr[2],x.shuntCurrent,1e-8)&&near(curr.reduce((a,b)=>a+b,0),0,1e-8)};
  });
  return {phase:p,expected,actual:z,checks:checks.every(x=>Object.values(x).every(Boolean))&&z.stable&&near(z.ref,0,1e-8)};
 });
 return {checks:{errors:!state.error&&errors.length===0,coverage:state.rows.length===c.phases.length,models:expectedNames.every(n=>modelNames.has(n))&&(state.instances??[]).length===2&&state.instances.every(x=>x===expectedNames[0]),hierarchy:state.independent&&hierarchy.length===2&&hierarchy.every(shape),electrical:measurements.every(x=>x.checks)},measurements};
}
try{
 for(const c of cases){
  let a,b;
  try{
   a=await newPage();const xml=await createFixture(a.page,c),first=await runFixture(a.page,xml,c);
   if(!first.snapshot)throw Error('Missing native subcircuit export: '+first.error);
   const before=evaluate(c,first,a.errors);
   // A new browser context has no cached user models. Only the exported XML
   // can supply the nested dependencies on the second load.
   b=await newPage();const second=await runFixture(b.page,first.snapshot,c),after=evaluate(c,second,b.errors);
   const checks={first:Object.values(before.checks).every(Boolean),freshImport:Object.values(after.checks).every(Boolean),roundtrip:before.measurements.length===after.measurements.length&&before.measurements.every((z,i)=>z.actual.output.every((v,j)=>Math.abs(v-after.measurements[i].actual.output[j])<1e-8))};
   rows.push({...c,checks,evidence:{before,after,models:first.models,hierarchy:first.hierarchy},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors:[...(a?.errors??[]),...(b?.errors??[])]});}finally{await a?.context.close();await b?.context.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-subcircuit-hierarchy.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
