// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const phase=(a,b,q,n)=>({inputs:[a,b],outputs:[q,n]});
const clockPattern=[[0,0],[0,1],[1,1],[1,0],[1,1],[0,1],[0,0],[0,1],[1,0],[1,1],[1,0],[0,0]];
function edgePhases(rising){
 let q=0,n=0,prior=0;
 return clockPattern.map(([d,clk])=>{if(rising?clk&&!prior:!clk&&prior){q=d;n=1-d;}prior=clk;return phase(d,clk,q,n);});
}
const cases=[
 {name:'truth-table',rules:'# XOR and AND\n00=00\n01=10\n10=10\n11=01',inputs:'A,B',outputs:'X,C',phases:[[0,0],[1,1],[0,1],[1,0],[0,0],[1,1]].map(([a,b])=>phase(a,b,a^b,a&b)),tri:false},
 {name:'rising-edge',rules:'0+=01\n1+=10',inputs:'D,CLK',outputs:'Q,NQ',phases:edgePhases(true),tri:false},
 {name:'falling-edge',rules:'0-=01\n1-=10',inputs:'D,CLK',outputs:'Q,NQ',phases:edgePhases(false),tri:false},
 {name:'tri-state',rules:'# Disabled outputs float\n?0=__\n01=01\n11=10',inputs:'D,EN',outputs:'Q,NQ',phases:[[0,0],[0,1],[1,1],[1,0],[0,0],[0,1],[0,0],[1,1],[1,0]].map(([d,en])=>phase(d,en,en?d:null,en?1-d:null)),tri:true}
].map(c=>({...c,id:'UserDefinedLogicElm',model:'CS_'+c.name.replaceAll('-','_'),load:1000,bias:c.tri?2:0,high:5}));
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
    if(p.posts!==4||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native custom logic default geometry mismatch');
    const parse=x=>new w.DOMParser().parseFromString(x,'application/xml'),doc=parse(p.xml),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Native custom logic XML missing');
    const model=doc.createElement('clm');
    for(const [k,v] of Object.entries({nm:c.model,f:0,in:c.inputs,o:c.outputs,if:c.name}))model.setAttribute(k,String(v));
    model.textContent=c.rules;doc.documentElement.insertBefore(model,e);
    e.setAttribute('mo',c.model);e.setAttribute('hv',String(c.high));
    const label=(x,y,nm)=>'<ln x="'+[x,y,x+32,y].join(' ')+'" f="0" te="'+nm+'"/>';
    const parts=[];
    for(let i=0;i<2;i++){
     const {x,y}=p.coordinates[i],sx=1024+i*176;
     parts.push(label(x,y,'IN'+i),'<ExtVoltage x="'+sx+' 64 '+sx+' 32" f="0" wf="1" maxv="0" nm="STEP'+i+'"/>',label(sx,64,'IN'+i));
     const q=p.coordinates[i+2];parts.push(label(q.x,q.y,'OUT'+i),'<r x="'+sx+' 224 '+(sx+64)+' 224" f="0" r="'+c.load+'"/>',label(sx,224,'OUT'+i),label(sx+64,224,'BIAS'));
    }
    parts.push('<R x="1440 64 1440 32" f="0" wf="0" maxv="'+c.bias+'"/>',label(1440,64,'BIAS'),'<g x="896 640 896 656" f="0"/>',label(896,640,'REF'));
    const xml=new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>');
    await s.importCircuit(xml,false);
    // Check an actual model export and reimport before the electrical run.
    // Output history is intentionally not claimed to survive this operation.
    const snapshot=s.exportCircuit(),saved=parse(snapshot).documentElement;
    const def=[...saved.querySelectorAll('clm')].find(x=>x.getAttribute('nm')===c.model);
    const params={name:saved.querySelector(p.tag)?.getAttribute('mo'),model:def?{inputs:def.getAttribute('in'),outputs:def.getAttribute('o'),rules:def.textContent.trim(),info:def.getAttribute('if')}:null};
    await s.importCircuit(snapshot,false);
    const es=s.getElements(),dut=es.find(x=>x.getType()==='CustomLogicElm'),rs=es.filter(x=>x.getType()==='ResistorElm');
    if(!dut||dut.getPostCount()!==4||rs.length!==2)throw Error('Native custom logic reimport mismatch');
    const state={rows:[],done:false,error:null,params};w.__customLogic=state;
    let index=0,steps=0,last=s.getTime(),prev=null;
    const drive=i=>c.phases[i].inputs.forEach((v,j)=>s.setExtVoltage('STEP'+j,c.high*v));
    drive(0);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime();if(t<=last)return;last=t;steps++;
      if(steps<7)return;
      const v=n=>s.getNodeVoltage(n),z={index,t,inputs:[v('IN0'),v('IN1')],outputs:[v('OUT0'),v('OUT1')],native:[dut.getVoltage(2),dut.getVoltage(3)],internal:c.tri?[dut.getVoltage(4),dut.getVoltage(5)]:[],current:rs.map(x=>x.getCurrent()),bias:v('BIAS'),ref:v('REF')};
      if(!Object.values(z).flat().every(Number.isFinite))throw Error('Nonfinite custom logic sample');
      if(steps===7){prev=z;return;}
      z.stable=!!prev&&z.outputs.every((x,j)=>Math.abs(x-prev.outputs[j])<1e-8);
      state.rows.push(z);index++;steps=0;prev=null;
      if(index===c.phases.length){state.done=true;return;}drive(index);
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__customLogic?.done,null,{timeout:60000});
   const state=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__customLogic;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   const measurements=state.rows.map(z=>{
    const p=c.phases[z.index],expected=p.outputs.map((q,j)=>{
     if(!c.tri)return q*c.high;
     const r=q===null?1e8:1e-3,v=q===null?z.internal[j]:q*c.high;
     return (v*c.load+c.bias*r)/(c.load+r);
    });
    const checks={inputs:z.inputs.every((v,j)=>near(v,p.inputs[j]*c.high,1e-8)),outputs:z.outputs.every((v,j)=>near(v,expected[j],1e-6)),native:z.outputs.every((v,j)=>near(v,z.native[j],1e-8)),load:z.current.every((i,j)=>near(i,(z.outputs[j]-c.bias)/c.load,1e-8)),bias:near(z.bias,c.bias,1e-8)&&near(z.ref,0,1e-8),triState:!c.tri||p.outputs.every((q,j)=>q===null?Math.abs(z.current[j])<1e-7:near(z.internal[j],q*c.high,1e-8)),stable:z.stable};
    return {phase:p,expected,actual:z,checks};
   });
   const p=state.params,checks={errors:errors.length===0&&!state.error,coverage:state.rows.length===c.phases.length,model:p.name===c.model&&p.model?.inputs===c.inputs&&p.model?.outputs===c.outputs&&p.model?.rules===c.rules&&p.model?.info===c.name,electrical:measurements.every(x=>Object.values(x.checks).every(Boolean))};
   rows.push({id:c.id,name:c.name,checks,evidence:{phases:measurements.length,model:p,measurements},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({id:c.id,name:c.name,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-custom-logic.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
