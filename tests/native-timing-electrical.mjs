// SPDX-License-Identifier: GPL-2.0-or-later
// Native hysteresis, monostable, and 555 threshold/oscillator fixtures.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const hyst=[0,2,3.2,3.5,2.5,1.8,1.5,2.5],logic=[0,0,0,1,1,1,0,0];
const latch=[
 {tr:4,th:4,rst:0,q:0},{tr:4,th:2,rst:5,q:0},
 {tr:1,th:2,rst:5,q:1},{tr:2,th:2,rst:5,q:1},
 {tr:2,th:4,rst:5,q:0},{tr:1,th:4,rst:5,q:1},
 {tr:1,th:2,rst:0,q:0},{tr:4,th:2,rst:5,q:1},
 {tr:4,th:4,rst:5,q:0}
];
const cases=[
 ...['SchmittElm','InvertingSchmittElm'].map(id=>({id,mode:'hyst',dt:25e-6})),
 ...[false,true].map(retriggerable=>({id:'MonostableElm',mode:'mono',retriggerable,dt:25e-6})),
 {id:'TimerElm',mode:'latch',dt:25e-6},
 ...[5e-6,2.5e-6].map(dt=>({id:'TimerElm',mode:'oscillator',dt}))
];
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csConstructPreview==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,{c,hyst,latch})=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);
    const p=await s.csConstructPreview(c.id),timer=c.id==='TimerElm',mono=c.mode==='mono',osc=c.mode==='oscillator';
    const names=timer?['DIS',osc?'CAP':'TRIG',osc?'CAP':'THRES','SUP','CTL','OUT','RST','REF']:mono?['IN','OUT','BAR']:['IN','OUT'];
    if(p.posts!==names.length||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native timing pin mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    doc.documentElement.setAttribute('ts',String(c.dt));
    if(mono){e.setAttribute('dl','0.004');e.setAttribute('rt',String(c.retriggerable));}
    if(c.mode==='hyst'){e.setAttribute('lt','1.66');e.setAttribute('ut','3.33');e.setAttribute('lon','5');e.setAttribute('loff','0');}
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const rail=(x,n,v)=>parts.push(add('R',x+' 64 '+x+' 32',0,'wf="0" maxv="'+v+'"'),label(x,64,n));
    const input=(x,n)=>parts.push(add('ExtVoltage',x+' 64 '+x+' 32',0,'wf="1" maxv="0" nm="'+n+'"'),label(x,64,n));
    const res=(x,a,b,r)=>parts.push(add('r',x+' 384 '+(x+64)+' 384',0,'r="'+r+'"'),label(x,384,a),label(x+64,384,b));
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,names[i])));
    res(640,'OUT','REF',1000);
    if(timer){
     rail(640,'SUP',5);res(784,'SUP','DIS',osc?10000:1000);
     if(osc){rail(784,'RST',5);res(928,'DIS','CAP',10000);parts.push(add('c','928 512 992 512',2,'c="1e-7" iv="0" sr="0"'),label(928,512,'CAP'),label(992,512,'REF'));}
     else{input(784,'TRIG');input(928,'THRES');input(1072,'RST');}
    }else{input(640,'IN');if(mono)res(784,'BAR','REF',1000);}
    parts.push(add('g','544 640 544 656',0,''),label(544,640,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()===c.id),rs=es.filter(e=>e.getType()==='ResistorElm');
    if(!device||rs.length!==(osc?3:timer||mono?2:1))throw Error('Native timing fixture import mismatch');
    const el=new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml').documentElement.querySelector(p.tag);
    let index=0,phaseStart=s.getTime(),start=phaseStart,last=start;
    const state={rows:[],done:false,error:null,params:Object.fromEntries([...el.attributes].map(a=>[a.name,a.value]))};w.__timing=state;
    const drive=()=>{
     if(c.mode==='hyst')s.setExtVoltage('IN',hyst[index]);
     if(c.mode==='latch'){const a=latch[index];s.setExtVoltage('TRIG',a.tr);s.setExtVoltage('THRES',a.th);s.setExtVoltage('RST',a.rst);}
    };
    drive();if(mono)s.setExtVoltage('IN',0);
    // Two trigger pulses inside the first pulse width, then a later trigger.
    const schedule=[[.001,5],[.0015,0],[.003,5],[.0035,0],[.009,5],[.0095,0]];
    let event=0;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const t=now-start,v=n=>s.getNodeVoltage(n);
      const row={index,t,ref:v('REF'),out:v('OUT'),current:rs[0].getCurrent()};
      if(timer)Object.assign(row,{sup:v('SUP'),rst:v('RST'),ctl:v('CTL'),dis:v('DIS'),pull:rs[1].getCurrent(),...(osc?{cap:v('CAP'),timing:rs[2].getCurrent()}:{tr:v('TRIG'),th:v('THRES')})});
      else Object.assign(row,{input:v('IN'),...(mono?{bar:v('BAR'),barCurrent:rs[1].getCurrent()}:{})});
      if(!Object.values(row).every(Number.isFinite))throw Error('Nonfinite timing sample');
      if(osc||mono){
       state.rows.push(row);
       if(mono&&event<schedule.length&&t>=schedule[event][0])s.setExtVoltage('IN',schedule[event++][1]);
       if(t>=(osc?.015:.015))state.done=true;
       if(state.rows.length>10000)throw Error('Sample limit');
       return;
      }
      if(now-phaseStart<.001)return;
      state.rows.push(row);index++;
      if(index===(timer?latch.length:hyst.length)){state.done=true;return;}phaseStart=now;drive();
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },{c,hyst,latch});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__timing?.done,null,{timeout:60000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__timing;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t,a=v.rows;
   const basic=r=>near(r.ref,0,1e-8)&&near(r.current,r.out/1000,1e-8);
   if(c.mode==='hyst'||c.mode==='latch'){
    for(const r of a){
     const isTimer=c.mode==='latch',p=isTimer?latch[r.index]:null,q=isTimer?p.q:c.id==='SchmittElm'?logic[r.index]:1-logic[r.index];
     const checks={branch:basic(r),output:near(r.out,isTimer?q*5*1000/1001:5*q,.001),input:isTimer?near(r.tr,p.tr,.001)&&near(r.th,p.th,.001)&&near(r.rst,p.rst,.001):near(r.input,hyst[r.index],.001)};
     if(isTimer)Object.assign(checks,{supply:near(r.sup,5,.001),control:near(r.ctl,10/3,.001),discharge:near(r.dis,q?5:5*10/1010,.001)&&near(r.pull,(5-r.dis)/1000,1e-8)});
     rows.push({...c,phase:r.index,checks,actual:r,pass:Object.values(checks).every(Boolean)&&!v.error&&errors.length===0});
    }
    if(v.error||a.length!==(c.mode==='latch'?latch.length:hyst.length)||errors.length)rows.push({...c,pass:false,error:v.error??'Incomplete phases or browser errors',errors});
   }else{
    const edges=[],inputEdges=[];for(let i=1;i<a.length;i++){const p=a[i-1],r=a[i];if((p.out>2.5)!==(r.out>2.5))edges.push({t:r.t,high:r.out>2.5,cap:r.cap});if(c.mode==='mono'&&(p.input>2.5)!==(r.input>2.5))inputEdges.push({t:r.t,high:r.input>2.5});}
    let checks={coverage:a.length>=Math.floor(.015/c.dt)-2&&!v.error,branch:a.every(basic),errors:errors.length===0},evidence={samples:a.length,edges,inputEdges};
    if(c.mode==='mono'){
     const rise=inputEdges.filter(e=>e.high),e=edges;
     Object.assign(checks,{params:near(Number(v.params.dl),.004,1e-12)&&(v.params.rt==='true'||v.params.rt==='1')===c.retriggerable,
      complementary:a.every(r=>near(r.out+r.bar,5,.001)&&near(r.barCurrent,r.bar/1000,1e-8)),
      triggers:rise.length===3&&e.length===4&&e[0].high&&!e[1].high&&e[2].high&&!e[3].high,
      timing:rise.length===3&&e.length===4&&near(e[0].t,rise[0].t,2*c.dt)&&near(e[1].t,rise[c.retriggerable?1:0].t+.004,3*c.dt)&&near(e[2].t,rise[2].t,2*c.dt)&&near(e[3].t,rise[2].t+.004,3*c.dt)});
    }else{
     // RC charge: RA+RB. Discharge: RB+(RA||10 ohm), toward
     // Thevenin voltage of RA and the native discharge transistor resistance.
     const low=5/3,high=10/3,ve=5*10/10010;
     const highTime=20000*1e-7*Math.log((5-low)/(5-high));
     const lowTime=(10000+10000*10/10010)*1e-7*Math.log((high-ve)/(low-ve));
     const settled=edges.filter(e=>e.t>.003),durations=settled.slice(1).map((e,i)=>({high:!e.high,dt:e.t-settled[i].t}));
     Object.assign(checks,{supply:a.every(r=>near(r.sup,5,.001)&&near(r.ctl,10/3,.001)&&near(r.rst,5,.001)),
      switching:settled.length>=8&&settled.every(e=>near(e.cap,e.high?low:high,.035)),
      periods:durations.length>=7&&durations.every(p=>near(p.dt,p.high?highTime:lowTime,4*c.dt+.00002)),
      discharge:a.every(r=>near(r.pull,(5-r.dis)/10000,1e-8)&&near(r.timing,(r.dis-r.cap)/10000,1e-8))});
     evidence={...evidence,expectedHighS:highTime,expectedLowS:lowTime,durations};
    }
    rows.push({...c,checks,evidence,pass:Object.values(checks).every(Boolean)});
   }
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify({id:c.id,mode:c.mode,dt:c.dt,passed:rows.filter(r=>r.id===c.id&&r.mode===c.mode&&r.pass).length,failed:rows.filter(r=>r.id===c.id&&r.mode===c.mode&&!r.pass)}));
 }
}finally{
 const expected=29,pass=rows.length===expected&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-timing-electrical.json',JSON.stringify({pass,expected,rows,blocked},null,2));await browser.close();
 console.log(JSON.stringify({expected,passed:rows.filter(r=>r.pass).length,failed:rows.filter(r=>!r.pass).length}));if(!pass)process.exitCode=1;
}
