// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {coilCurrentBE} from '../web/native-relay-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[[0,0,1,1],[1,0,1,0]].flatMap(sequence=>[100e-6,200e-6].map(dt=>({sequence,dt,L:.02,R:20,on:.08,off:.035,delay:.004,drive:5,aux:3,load:1000,ron:.05,roff:1e6})));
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
    const p=await s.csConstructPreview('RelayCoilElm'),src=await s.csConstructPreview('ExtVoltageElm'),contact=await s.csConstructPreview('RelayContactElm');
    if(p.posts!==2||src.posts!==1||contact.posts!==2)throw Error('Native set/reset geometry mismatch');
    const parse=x=>new w.DOMParser().parseFromString(x,'application/xml'),doc=parse(p.xml),e=doc.documentElement.querySelector(p.tag),se=parse(src.xml).documentElement.querySelector(src.tag),ce=parse(contact.xml).documentElement.querySelector(contact.tag);
    if(!e||!se||!ce)throw Error('Native set/reset fixture XML missing');
    doc.documentElement.setAttribute('ts',String(c.dt));
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const copy=doc.importNode(e,true);
    const configureCoil=(el,i)=>{for(const [k,v] of Object.entries({lb:'K1',in:c.L,oc:c.on,ofc:c.off,cr:c.R,swt:c.delay,tp:4+i,ci:0,st:0,sp:0}))el.setAttribute(k,String(v));};
    configureCoil(e,0);configureCoil(copy,1);
    const delta=256,xy=copy.getAttribute('x').trim().split(/\s+/).map(Number);if(xy.length!==4||!xy.every(Number.isFinite))throw Error('Invalid coil coordinates');
    copy.setAttribute('x',xy.map((n,i)=>n+(i%2===0?delta:0)).join(' '));doc.documentElement.appendChild(copy);
    for(let i=0;i<2;i++){
     p.coordinates.forEach(({x,y},j)=>parts.push(label(x+i*delta,y,j===0?'DRIVE'+i:'REF')));
     const k=doc.importNode(se,true),x=640+i*160;
     for(const [name,v] of Object.entries({x:x+' 64 '+x+' 32',nm:'COIL_STEP'+i,wf:1,ir:0}))k.setAttribute(name,String(v));
     doc.documentElement.appendChild(k);parts.push(label(x,64,'DRIVE'+i));
    }
    parts.push(add('R','960 64 960 32',0,'wf="0" maxv="'+c.aux+'"'),label(960,64,'AUX'),add('g','960 720 960 736',0,''),label(960,720,'REF'));
    for(let i=0;i<2;i++){
     const y=400+i*80,k=doc.importNode(ce,true);
     for(const [name,v] of Object.entries({x:'512 '+y+' 576 '+y,lb:'K1',ron:c.ron,roff:c.roff,f:i===0?4:6,ip:i===0?1:0}))k.setAttribute(name,String(v));
     doc.documentElement.appendChild(k);parts.push(label(512,y,'AUX'),label(576,y,'OUT'+i),add('r','640 '+y+' 704 '+y,0,'r="'+c.load+'"'),label(640,y,'OUT'+i),label(704,y,'REF'));
    }
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const elements=()=>{const es=s.getElements();return {coils:es.filter(x=>x.getType()==='RelayCoilElm'),contacts:es.filter(x=>x.getType()==='RelayContactElm'),rs:es.filter(x=>x.getType()==='ResistorElm')};};
    let {coils,contacts,rs}=elements();
    if(coils.length!==2||contacts.length!==2||rs.length!==2)throw Error('Native set/reset import mismatch');
    const snap=()=>{const d=parse(s.exportCircuit()).documentElement,attrs=el=>Object.fromEntries([...el.attributes].map(a=>[a.name,a.value]));return {coils:[...d.querySelectorAll(p.tag)].map(attrs),contacts:[...d.querySelectorAll(contact.tag)].map(attrs)};};
    const setDrive=(i,v)=>s.setExtVoltage('COIL_STEP'+i,v);
    setDrive(0,0);setDrive(1,0);
    const schedule=c.sequence.flatMap((i,j)=>[[.005+j*.03,i,i===0?c.drive:-c.drive],[.020+j*.03,i,0]]);
    const state={samples:[],retained:[],done:false,error:null,params:snap(),phase:0,final:null,reloaded:null};w.__sr=state;
    let start=s.getTime(),last=start;
    const sample=(t)=>{const v=n=>s.getNodeVoltage(n),z={t,ref:v('REF'),drive:[v('DRIVE0'),v('DRIVE1')],i:coils.map(x=>x.getCurrent()),out:[v('OUT0'),v('OUT1')],branch:rs.map(x=>x.getCurrent())};
      if(![t,z.ref,...z.drive,...z.i,...z.out,...z.branch].every(Number.isFinite))throw Error('Nonfinite set/reset sample');return z;};
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const now=s.getTime();if(now<=last)return;last=now;
      const t=now-start;state.samples.push(sample(t));
      if(state.phase<schedule.length&&t>=schedule[state.phase][0]){const [,i,v]=schedule[state.phase++];setDrive(i,v);}
      if(t>=.005+c.sequence.length*.03){state.final=snap();state.done=true;}
      if(state.samples.length>2500)throw Error('Set/reset sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
    w.__reloadSR=async()=>{
     s.setSimRunning(false);s.ontimestep=null;
     if(state.error||!state.final)return;
     const xml=s.exportCircuit();await s.importCircuit(xml,false);
     ({coils,contacts,rs}=elements());if(coils.length!==2||contacts.length!==2||rs.length!==2)throw Error('Native set/reset reimport mismatch');
     state.reloaded=snap();setDrive(0,0);setDrive(1,0);
     start=s.getTime();last=start;state.done=false;
     s.ontimestep=()=>{if(state.done)return;try{const now=s.getTime();if(now<=last)return;last=now;state.retained.push(sample(now-start));if(now-start>=.008)state.done=true;}catch(e){state.error=String(e.message??e);state.done=true;}};
     s.setSimRunning(true);
    };
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__sr?.done,null,{timeout:60000});
   await frame.evaluate(async f=>{await f.contentWindow.__reloadSR();});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__sr?.done,null,{timeout:30000});
   const state=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__sr;});
   const a=state.samples,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   if(a.length<3||!state.final||!state.reloaded)throw Error('Insufficient set/reset samples: '+state.error);
   const level=on=>c.aux*c.load/(c.load+(on?c.ron:c.roff));
   const observed=z=>z.out[0]>c.aux/2?1:0;
   const contactMatch=(z,pos)=>near(z.out[0],level(pos===1),1e-5)&&near(z.out[1],level(pos===0),1e-5);
   const window=(lo,hi)=>a.filter(z=>z.t>=lo&&z.t<=hi),stable=(lo,hi,pos)=>{const b=window(lo,hi);return b.length>4&&b.every(z=>contactMatch(z,pos));};
   let maxRL=0,maxKcl=0,expected=0;const actual=[],transitions=[];
   for(let j=0;j<a.length;j++){
    const z=a[j];maxKcl=Math.max(maxKcl,...z.branch.map((x,i)=>Math.abs(x-z.out[i]/c.load)));
    if(j===0)continue;
    const prev=a[j-1],dt=z.t-prev.t;
    for(let i=0;i<2;i++)maxRL=Math.max(maxRL,Math.abs(z.i[i]-coilCurrentBE(prev.i[i],z.drive[i],c.L,c.R,dt)));
    if(observed(z)!==observed(prev))actual.push({t:z.t,p:observed(z)});
   }
   const stages=c.sequence.map((coil,j)=>{
    const t=.005+j*.03,p=1-coil;if(p!==expected)transitions.push({start:t,end:t+.015,p});expected=p;
    const active=window(t+.011,t+.014),idle=window(t+.025,t+.028);
    return {coil,p,active:active.length>4&&active.every(z=>contactMatch(z,p)&&near(z.drive[coil],coil===0?c.drive:-c.drive,1e-8)&&Math.abs(z.i[coil])>.2&&Math.abs(z.i[1-coil])<.001),idle:idle.length>4&&idle.every(z=>contactMatch(z,p)&&z.drive.every(x=>near(x,0,1e-8))&&z.i.every(x=>Math.abs(x)<.001))};
   });
   const params=state.params,fin=state.final,rt=state.reloaded;
   const contactState=x=>x.contacts.map(k=>Number(k.ip??0));
   const common={errors:!state.error&&errors.length===0,coverage:a.length>=Math.floor((.005+c.sequence.length*.03)/c.dt)-2,ground:a.every(z=>near(z.ref,0,1e-8)),initial:stable(.001,.004,0),transitions:actual.length===transitions.length&&actual.every((x,i)=>x.p===transitions[i].p&&x.t>=transitions[i].start&&x.t<transitions[i].end),stages:stages.every(x=>x.active&&x.idle),retained:state.retained.length>=Math.floor(.008/c.dt)-2&&state.retained.slice(3).every(z=>contactMatch(z,expected)),persist:JSON.stringify(contactState(fin))===JSON.stringify(contactState(rt))&&contactState(rt)[0]===1-expected&&contactState(rt)[1]===expected};
   const coilChecks={...common,parameters:params.coils.length===2&&params.coils.every((x,i)=>x.lb==='K1'&&Number(x.tp)===4+i&&Number(x.in)===c.L&&Number(x.cr)===c.R&&Number(x.oc)===c.on&&Number(x.ofc)===c.off&&Number(x.swt)===c.delay),rl:maxRL<1e-7};
   const contactChecks={...common,parameters:params.contacts.length===2&&params.contacts.every((x,i)=>x.lb==='K1'&&Number(x.ron)===c.ron&&Number(x.roff)===c.roff&&(Number(x.f??0)&2)===2*i),kcl:maxKcl<1e-8};
   for(const [id,checks] of [['RelayCoilElm',coilChecks],['RelayContactElm',contactChecks]])rows.push({id,...c,checks,evidence:{samples:a.length,retainedSamples:state.retained.length,expectedTransitions:transitions,actual,stages,maxRL,maxKcl,finalPosition:expected,finalContacts:contactState(fin),reloadedContacts:contactState(rt)},pass:Object.values(checks).every(Boolean)});
  }catch(e){for(const id of ['RelayCoilElm','RelayContactElm'])rows.push({id,...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.slice(-2)));
 }
}finally{
 const pass=rows.length===2*cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-relay-set-reset.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
