// SPDX-License-Identifier: GPL-2.0-or-later
// Native delay buffer, phase detector and VCO, with independent loaded references.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const phase=[
 [0,0,2.5],[5,0,5],[0,0,5],[0,5,2.5],[0,0,2.5],
 [0,5,0],[0,0,0],[5,0,2.5],[0,0,2.5],[5,5,2.5],
 [0,0,2.5],[2.5,0,2.5],[0,0,2.5]
];
const cases=[
 ...[10e-6,5e-6].map(dt=>({id:'DelayBufferElm',dt,delay:.0005})),
 {id:'PhaseCompElm',dt:25e-6},
 ...[1,3].flatMap(control=>[5e-6,2.5e-6].map(dt=>({id:'VCOElm',dt,control})))
];
const cap=100e-9,R=10000,leak=1e6;
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csConstructPreview==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,{c,phase,cap,R})=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);
    const p=await s.csConstructPreview(c.id),delay=c.id==='DelayBufferElm',vco=c.id==='VCOElm';
    const names=delay?['IN','OUT']:vco?['IN','OUT','REF','CAP','R1','R2']:['IN','IN2','OUT'];
    if(p.posts!==names.length||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native signal pin mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    doc.documentElement.setAttribute('ts',String(c.dt));
    if(delay){e.setAttribute('dl',String(c.delay));e.setAttribute('th','2.5');e.setAttribute('hv','5');}
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const rail=(x,n,v)=>parts.push(add('R',x+' 64 '+x+' 32',0,'wf="0" maxv="'+v+'"'),label(x,64,n));
    const input=(x,n)=>parts.push(add('ExtVoltage',x+' 64 '+x+' 32',0,'wf="1" maxv="0" nm="'+n+'"'),label(x,64,n));
    const res=(x,a,b,r)=>parts.push(add('r',x+' 400 '+(x+64)+' 400',0,'r="'+r+'"'),label(x,400,a),label(x+64,400,b));
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,names[i])));
    res(800,'OUT','REF',1000);
    if(vco){
     rail(800,'IN',c.control);res(944,'R1','REF',R);res(1088,'R2','REF',R);
     parts.push(add('c','944 512 1008 512',2,'c="'+cap+'" iv="0" sr="0"'),label(944,512,'CAP'),label(1008,512,'REF'));
    }else{
     input(800,'IN');
     if(!delay){input(944,'IN2');rail(1088,'SUP',5);res(944,'SUP','OUT',1000);}
    }
    parts.push(add('g','704 640 704 656',0,''),label(704,640,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()===c.id),rs=es.filter(e=>e.getType()==='ResistorElm'),cp=es.find(e=>e.getType()==='CapacitorElm');
    const el=new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml').documentElement.querySelector(p.tag);
    if(!device||rs.length!==(vco?3:delay?1:2)||vco&&!cp||!el)throw Error('Native signal fixture import mismatch');
    let index=0,steps=0,start=s.getTime(),last=start,event=0;
    const state={rows:[],done:false,error:null,params:Object.fromEntries([...el.attributes].map(a=>[a.name,a.value]))};w.__sigTiming=state;
    // Short first pulse; long second pulse; short low gap inside long pulse.
    const schedule=[[.001,5],[.0012,0],[.002,5],[.0035,0],[.0037,5],[.0045,0],[.006,2.5],[.0068,0]];
    const drive=()=>{s.setExtVoltage('IN',phase[index][0]);s.setExtVoltage('IN2',phase[index][1]);};
    if(delay)s.setExtVoltage('IN',0);else if(!vco)drive();
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const t=now-start,v=n=>s.getNodeVoltage(n),row={index,t,input:v('IN'),out:v('OUT'),ref:v('REF'),load:rs[0].getCurrent()};
      if(vco)Object.assign(row,{cap:v('CAP'),capI:cp.getCurrent(),r1:v('R1'),r2:v('R2'),i1:rs[1].getCurrent(),i2:rs[2].getCurrent()});
      else if(!delay)Object.assign(row,{input2:v('IN2'),sup:v('SUP'),pull:rs[1].getCurrent()});
      if(!Object.values(row).every(Number.isFinite))throw Error('Nonfinite signal sample');
      if(delay||vco){
       state.rows.push(row);
       if(delay&&event<schedule.length&&t>=schedule[event][0])s.setExtVoltage('IN',schedule[event++][1]);
       if(t>=(delay?.008:.015))state.done=true;
       if(state.rows.length>10000)throw Error('Sample limit');
      }else{
       if(++steps<8)return;
       state.rows.push(row);index++;steps=0;
       if(index===phase.length){state.done=true;return;}drive();
      }
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },{c,phase,cap,R});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__sigTiming?.done,null,{timeout:60000});
   const state=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__sigTiming;});
   const a=state.rows,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   const basic=r=>near(r.ref,0,1e-8)&&near(r.load,r.out/1000,1e-8);
   if(c.id==='PhaseCompElm'){
    for(const z of a){
     const [v1,v2,expected]=phase[z.index],checks={branch:basic(z),sup:near(z.sup,5,1e-8),inputs:near(z.input,v1,1e-8)&&near(z.input2,v2,1e-8),
      output:near(z.out,expected,1e-8),pull:near(z.pull,(5-z.out)/1000,1e-8),
      highZ:expected!==2.5||near(z.load,z.pull,1e-8)};
     rows.push({...c,phase:z.index,expected,actual:z,checks,pass:Object.values(checks).every(Boolean)&&!state.error&&errors.length===0});
    }
    if(a.length!==phase.length||state.error||errors.length)rows.push({...c,pass:false,error:state.error??'Incomplete phases or browser errors',errors});
    continue;
   }
   const edges=[],inputEdges=[];
   for(let j=1;j<a.length;j++){
    const p=a[j-1],z=a[j];if((p.out>2.5)!==(z.out>2.5))edges.push({t:z.t,high:z.out>2.5,cap:z.cap});
    if((p.input>2.5)!==(z.input>2.5))inputEdges.push({t:z.t,high:z.input>2.5});
   }
   const duration=c.id==='DelayBufferElm'?.008:.015;
   const checks={coverage:a.length>=Math.floor(duration/c.dt)-2&&!state.error,branch:a.every(basic),logic:a.every(z=>near(z.out,0,1e-8)||near(z.out,5,1e-8)),errors:errors.length===0};
   let evidence={samples:a.length,edges,inputEdges};
   if(c.id==='DelayBufferElm'){
    // Reconstruct independent inertial input dwell from measured transitions.
    // The pinned implementation updates delayEndTime while input == output.
    const rise=inputEdges.filter(e=>e.high),fall=inputEdges.filter(e=>!e.high);
    Object.assign(checks,{params:Number(state.params.dl)===c.delay&&Number(state.params.th)===2.5&&Number(state.params.hv)===5,
     pulseSuppression:rise.length===3&&fall.length===3&&edges.length===2&&edges[0].high&&!edges[1].high,
     delay:rise.length===3&&fall.length===3&&edges.length===2&&near(edges[0].t,rise[1].t+c.delay,3*c.dt)&&near(edges[1].t,fall[2].t+c.delay,3*c.dt)});
   }else{
    // Native RC law: constant charge/discharge current plus the 1 Mohm
    // resistor across timing pins. Independent analytic crossing time.
    const I=(c.control+5)/R,eq=I*leak;
    const charge=leak*cap*Math.log((eq-.5)/(eq-4.5));
    const discharge=leak*cap*Math.log((eq+4.5)/(eq+.5));
    const settled=edges.filter(e=>e.t>.003);
    const durations=settled.slice(1).map((e,i)=>({high:!e.high,dt:e.t-settled[i].t}));
    let maxQ=0,maxKcl=0,maxTransitionResidual=0;
    for(let j=1;j<a.length;j++){
     const p=a[j-1],z=a[j],dt=z.t-p.t;
     maxQ=Math.max(maxQ,Math.abs(z.capI-cap*(z.cap-p.cap)/dt));
     // The output may switch on the same nonlinear step; allow either
     // direction only on that edge. Away from edges the current sign is fixed.
     const i=z.capI+z.cap/leak,err=Math.abs(i-(z.out>2.5?-I:I));
     if((z.out>2.5)===(p.out>2.5))maxKcl=Math.max(maxKcl,err);
     else maxTransitionResidual=Math.max(maxTransitionResidual,Math.min(Math.abs(i-I),Math.abs(i+I)));
    }
    Object.assign(checks,{rails:a.every(z=>near(z.input,c.control,1e-8)&&near(z.r1,c.control,1e-8)&&near(z.r2,5,1e-8)&&near(z.i1,c.control/R,1e-8)&&near(z.i2,5/R,1e-8)),
     crossings:settled.length>=8&&settled.every(e=>near(e.cap,e.high?4.5:.5,.15)),
     periods:durations.length>=7&&durations.every(p=>near(p.dt,p.high?discharge:charge,5*c.dt)),
     charge:maxQ<1e-8&&maxKcl<1e-8&&maxTransitionResidual<1e-8});
    evidence={...evidence,expectedLowS:charge,expectedHighS:discharge,durations,maxQ,maxKcl,maxTransitionResidual};
   }
   rows.push({...c,checks,evidence,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
 }
}finally{
 const expected=19,pass=rows.length===expected&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-signal-timing-electrical.json',JSON.stringify({pass,expected,rows,blocked},null,2));
 for(const id of [...new Set(cases.map(c=>c.id))])console.log(JSON.stringify({id,passed:rows.filter(r=>r.id===id&&r.pass).length,failed:rows.filter(r=>r.id===id&&!r.pass)}));
 await browser.close();if(!pass)process.exitCode=1;
}
