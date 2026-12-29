// SPDX-License-Identifier: GPL-2.0-or-later
// Native digital function truth tables and state tests with measured external voltage levels and output loads.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const phase=(inputs,outputs,description)=>({inputs,outputs,description});
const bits=(v,n=4)=>Array.from({length:n},(_,i)=>(v>>i)&1);
const half=Array.from({length:4},(_,i)=>{const a=i&1,b=i>>1;return phase([a,b],[(a+b)&1,(a+b)>>1],'A='+a+' B='+b);});
const full=[];
for(let a=0;a<16;a++)for(let b=0;b<16;b++)for(let carry=0;carry<2;carry++)
 full.push(phase([...bits(a),...bits(b),carry],bits(a+b+carry,5),'A='+a+' B='+b+' Cin='+carry));
const font=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg','abcefg','cdefg','adef','bcdeg','adefg','aefg'];
const decoder=font.map((seg,i)=>phase(bits(i).reverse(),Array.from('abcdefg',s=>Number(seg.includes(s))),'hex '+i.toString(16)));
const toggle=[
 phase([0,0],[0,1],'initial'),phase([0,1],[0,1],'disabled rising'),
 phase([1,1],[0,1],'T changes while high'),phase([1,0],[0,1],'falling holds'),
 phase([1,1],[1,0],'rising toggles'),phase([0,1],[1,0],'high holds'),
 phase([0,0],[1,0],'disabled setup'),phase([0,1],[1,0],'disabled rising holds'),
 phase([1,0],[1,0],'enabled setup'),phase([1,1],[0,1],'toggle again'),
 phase([1,0],[0,1],'falling holds')
];
const reg=[phase([0,0,0,0,0],[0,0,0,0],'initial')];
let word=0;
for(const next of [1,10,15,0,5]){
 reg.push(phase([...bits(next),0],bits(word),'data setup '+next));
 word=next;reg.push(phase([...bits(next),1],bits(word),'capture '+next));
 reg.push(phase([...bits(next^15),1],bits(word),'hold despite input change'));
}
const onehot=n=>Array.from({length:10},(_,i)=>Number(i===n));
const ring=[phase([0,0,0],onehot(0),'active-low reset'),phase([0,1,0],onehot(0),'reset release')];
for(let i=1;i<=10;i++)ring.push(phase([1,1,0],onehot(i%10),'advance '+i),phase([0,1,0],onehot(i%10),'falling holds'));
ring.push(phase([0,1,1],onehot(0),'inhibit setup'),phase([1,1,1],onehot(0),'inhibited rising'),phase([0,1,1],onehot(0),'inhibited falling'),phase([0,1,0],onehot(0),'inhibit release'),phase([1,1,0],onehot(1),'advance after inhibit'),phase([1,0,0],onehot(0),'asynchronous reset'));
const cases=[
 {id:'HalfAdderElm',inputPins:[2,3],outputPins:[0,1],phases:half},
 {id:'FullAdderElm',inputPins:[0,1,2,3,4,5,6,7,12],outputPins:[8,9,10,11,13],phases:full},
 {id:'SevenSegDecoderElm',inputPins:[7,8,9,10],outputPins:[0,1,2,3,4,5,6],phases:decoder},
 {id:'TFlipFlopElm',inputPins:[0,3],outputPins:[1,2],phases:toggle},
 {id:'LatchElm',inputPins:[0,1,2,3,8],outputPins:[4,5,6,7],phases:reg},
 {id:'DecadeElm',type:'RingCounterElm',inputPins:[0,1,12],outputPins:[2,3,4,5,6,7,8,9,10,11],phases:ring}
];
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csConstructPreview==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,{id,type,inputPins,outputPins,phases})=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);
    const p=await s.csConstructPreview(id),coords=p.coordinates;
    if(p.posts!==inputPins.length+outputPins.length||coords.some(c=>!c||!Number.isInteger(c.x)||!Number.isInteger(c.y)))throw Error('Unexpected default pin configuration');
    const add=(tag,x,flags,attrs)=>'<'+tag+' x="'+x+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const parts=[];
    inputPins.forEach((pin,i)=>{
     const {x,y}=coords[pin],sx=1024+i*112;
     parts.push(label(x,y,'IN'+i),add('ExtVoltage',sx+' 64 '+sx+' 32',0,'wf="1" maxv="0" nm="STEP'+i+'"'),label(sx,64,'IN'+i));
    });
    outputPins.forEach((pin,i)=>{
     const {x,y}=coords[pin],sx=1024+i*112;
     parts.push(label(x,y,'OUT'+i),add('r',sx+' 224 '+(sx+64)+' 224',0,'r="1000"'),label(sx,224,'OUT'+i),label(sx+64,224,'REF'));
    });
    parts.push(add('g','896 640 896 656',0,''),label(896,640,'REF'));
    await s.importCircuit(p.xml.replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),res=es.filter(e=>e.getType()==='ResistorElm');
    if(!es.some(e=>e.getType()===(type??id))||res.length!==outputPins.length||es.filter(e=>e.getType()==='ExtVoltageElm').length!==inputPins.length)throw Error('Native bench import mismatch');
    let index=0,start=s.getTime(),last=start,accepted=0,previous=null;
    const state={rows:[],done:false,error:null};w.__sequence=state;
    const drive=i=>phases[i].inputs.forEach((v,j)=>s.setExtVoltage('STEP'+j,v*5));
    drive(0);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime();if(t<=last)return;last=t;
      accepted++;
      // The full adder is algebraic (no timing/propagation model).
      // Sample after eight accepted steps, not after a wall-clock-dependent
      // 200 us simulation dwell. Require two consecutive stable measurements.
      if(id==='FullAdderElm'?accepted<7:t-start<.0002)return;
      const v=n=>s.getNodeVoltage(n);
      const row={index,time:t,inputs:inputPins.map((_,i)=>v('IN'+i)),outputs:outputPins.map((_,i)=>v('OUT'+i)),currents:res.map(r=>r.getCurrent()),ref:v('REF'),accepted};
      if(id==='FullAdderElm'){
       if(accepted===7){previous=row;return;}
       row.stable=!!previous&&['inputs','outputs','currents'].every(k=>row[k].every((x,i)=>Number.isFinite(x)&&Math.abs(x-previous[k][i])<=(k==='currents'?1e-8:1e-6)));
      }else row.stable=true;
      state.rows.push(row);
      index++;if(index===phases.length){state.done=true;return;}start=t;accepted=0;previous=null;drive(index);
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   let timedOut=null;
   try{await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__sequence?.done,null,{timeout:120000});}
   catch(e){timedOut=String(e.message??e);}
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__sequence;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   for(const a of v.rows){
    const p=c.phases[a.index];
    const checks={inputs:a.inputs.every((x,i)=>near(x,p.inputs[i]*5,.001)),outputs:a.outputs.every((x,i)=>near(x,p.outputs[i]*5,.001)),currents:a.currents.every((x,i)=>near(x,p.outputs[i]*.005,1e-7)),ground:near(a.ref,0,.001),stable:a.stable===true,accepted:c.id!=='FullAdderElm'||a.accepted===8};
    rows.push({id:c.id,description:p.description,expected:p,actual:a,checks,pass:Object.values(checks).every(Boolean)&&!v.error&&errors.length===0});
   }
   if(timedOut||v.error||v.rows.length!==c.phases.length||errors.length)rows.push({id:c.id,pass:false,error:timedOut??v.error??'Incomplete phases or browser errors',observed:v.rows.length,expected:c.phases.length,errors});
  }catch(e){rows.push({id:c.id,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify({id:c.id,expected:c.phases.length,passed:rows.filter(r=>r.id===c.id&&r.pass).length,failed:rows.filter(r=>r.id===c.id&&!r.pass)}));
 }
}finally{
 const expected=cases.reduce((n,c)=>n+c.phases.length,0),pass=rows.length===expected&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-digital-functions-electrical.json',JSON.stringify({pass,expected,rows,blocked},null,2));await browser.close();
 console.log(JSON.stringify({expected,passed:rows.filter(r=>r.pass).length,failed:rows.filter(r=>!r.pass).length}));
 if(!pass)process.exitCode=1;
}
