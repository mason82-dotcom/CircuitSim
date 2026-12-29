// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[
 ...[0,1,2].flatMap(mode=>Array.from({length:16},(_,word)=>({id:'DecimalDisplayElm',mode,word,values:Array.from({length:4},(_,i)=>(word>>i&1)?5:0),expected:word.toString([10,16,8][mode]).toUpperCase()}))),
 ...[0,127,0b0101010,0b1010101].map(word=>({id:'SevenSegElm',word,values:Array.from({length:7},(_,i)=>(word>>i&1)?5:0),expected:Array.from({length:7},(_,i)=>word>>i&1).reduce((a,b)=>a+b,0)})),
 ...[[0,0],[0,7],[7,0],[7,7]].map(([row,col])=>({id:'LEDArrayElm',row,col,values:Array.from({length:16},(_,i)=>i<8?(i===col?0:3):(i-8===row?3:0)),resistance:330}))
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
    const p=await s.csConstructPreview(c.id),led=c.id==='LEDArrayElm',decimal=c.id==='DecimalDisplayElm';
    if(p.posts!==c.values.length||new Set(p.coordinates.map(q=>q.x+','+q.y)).size!==p.posts)throw Error('Native display geometry mismatch');
    const parse=x=>new w.DOMParser().parseFromString(x,'application/xml'),doc=parse(p.xml),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Native display XML missing');
    doc.documentElement.setAttribute('ts','0.00005');
    const attrs=decimal?{bc:4,dm:c.mode,hv:5}:led?{sx:8,sy:8}:{ba:7,ex:0,di:0,hv:5};
    for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,'PIN'+i)));
    for(let i=0;i<c.values.length;i++){
     const x=640+(i%4)*192,y=64+Math.floor(i/4)*176;
     parts.push(add('R',x+' '+y+' '+x+' '+(y-32),0,'wf="0" maxv="'+c.values[i]+'"'),label(x,y,led?'DRV'+i:'PIN'+i));
     if(led)parts.push(add('r',x+' '+(y+80)+' '+(x+64)+' '+(y+80),0,'r="'+c.resistance+'"'),label(x,y+80,'DRV'+i),label(x+64,y+80,'PIN'+i));
    }
    parts.push(add('g','1600 800 1600 816',0,''),label(1600,800,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(x=>x.getType()===c.id),rs=es.filter(x=>x.getType()==='ResistorElm');
    if(!device||device.getPostCount()!==c.values.length||rs.length!==(led?16:0))throw Error('Native display import mismatch');
    const saved=parse(s.exportCircuit()).documentElement.querySelector(p.tag),state={done:false,error:null,params:Object.fromEntries([...saved.attributes].map(a=>[a.name,a.value])),sample:null,frames:[]};w.__displayCheck=state;
    // Observe actual browser canvas drawing calls without altering colors,
    // simulation values, or text. Collect only after electrical settling.
    const proto=w.CanvasRenderingContext2D.prototype,orig={fillText:proto.fillText,fill:proto.fill,beginPath:proto.beginPath,lineTo:proto.lineTo};
    const pathLengths=new WeakMap();let events=[];
    proto.beginPath=function(...args){pathLengths.set(this,0);return orig.beginPath.apply(this,args);};
    proto.lineTo=function(...args){pathLengths.set(this,(pathLengths.get(this)||0)+1);return orig.lineTo.apply(this,args);};
    proto.fillText=function(t,...args){if(state.sample&&decimal&&/^[0-9A-F]{1,2}$/.test(String(t)))events.push({text:String(t),font:this.font});return orig.fillText.call(this,t,...args);};
    proto.fill=function(...args){const color=String(this.fillStyle).toLowerCase(),lines=pathLengths.get(this)||0;if(state.sample&&!led&&!decimal&&lines===6&&(color==='#ff0000'||color==='#1e0000'))events.push({color});return orig.fill.apply(this,args);};
    const capture=()=>{if(events.length){state.frames.push(events);events=[];}if(!state.done)w.requestAnimationFrame(capture);};w.requestAnimationFrame(capture);
    const start=s.getTime();s.ontimestep=()=>{
     if(state.done||state.sample)return;
     try{
      if(s.getTime()-start<.005)return;
      const v=n=>s.getNodeVoltage(n);
      state.sample={pins:c.values.map((_,i)=>v('PIN'+i)),native:c.values.map((_,i)=>device.getVoltage(i)),drive:led?c.values.map((_,i)=>v('DRV'+i)):[],current:rs.map(r=>r.getCurrent())};
      if(!Object.values(state.sample).flat().every(Number.isFinite))throw Error('Nonfinite display sample');
      if(led)state.done=true;
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
    w.__finishDisplay=()=>{state.done=true;s.setSimRunning(false);s.ontimestep=null;Object.assign(proto,orig);return state;};
   },c);
   await page.waitForFunction(()=>{const q=document.querySelector('#frame').contentWindow.__displayCheck;return q?.done||q?.sample&&q.frames.length>=3;},null,{timeout:30000});
   const state=await frame.evaluate(f=>f.contentWindow.__finishDisplay());
   const v=state.sample,p=state.params,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   if(!v)throw Error('No electrical sample: '+state.error);
   const checks={errors:errors.length===0&&!state.error,pins:v.pins.every((x,i)=>near(x,v.native[i],1e-8))};
   let evidence;
   if(c.id==='DecimalDisplayElm'){
    const frames=state.frames.map(f=>f.filter(x=>/\b(?:[1-9][0-9])px\b/.test(x.font??'')).map(x=>x.text));
    Object.assign(checks,{params:Number(p.bc)===4&&Number(p.dm??0)===c.mode,levels:v.pins.every((x,i)=>near(x,c.values[i],1e-8)),draw:frames.length>=3&&frames.every(f=>f.includes(c.expected))});
    evidence={frames,pins:v.pins,expected:c.expected};
   }else if(c.id==='SevenSegElm'){
    const counts=state.frames.map(f=>({on:f.filter(x=>x.color==='#ff0000').length,off:f.filter(x=>x.color==='#1e0000').length}));
    Object.assign(checks,{params:Number(p.ba)===7&&Number(p.ex??0)===0&&Number(p.di??0)===0,levels:v.pins.every((x,i)=>near(x,c.values[i],1e-8)),draw:counts.length>=3&&counts.every(f=>f.on>=c.expected&&f.off>=7-c.expected&&f.on+f.off>=7&&f.on*(7-c.expected)===f.off*c.expected)});
    evidence={counts,expected:c.expected,pins:v.pins};
   }else{
    const j=c.row+8,k=c.col,selected=v.current[j],sink=-v.current[k],off=v.current.filter((_,i)=>i!==j&&i!==k);
    Object.assign(checks,{params:Number(p.sx)===8&&Number(p.sy)===8,drive:v.drive.every((x,i)=>near(x,c.values[i],1e-8)),ohm:v.current.every((x,i)=>near(x,(v.drive[i]-v.pins[i])/c.resistance,1e-8)),conduction:selected>.0005&&sink>.0005&&near(selected,sink,1e-6),unselected:off.every(x=>Math.abs(x)<1e-6),kcl:Math.abs(v.current.reduce((a,b)=>a+b,0))<1e-8,forward:v.pins[j]-v.pins[k]>.8&&v.pins[j]-v.pins[k]<3});
    evidence={selected,sink,maxUnselected:Math.max(...off.map(Math.abs)),forwardV:v.pins[j]-v.pins[k],currents:v.current};
   }
   rows.push({...c,checks,evidence,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-display-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
