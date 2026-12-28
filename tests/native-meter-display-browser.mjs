// SPDX-License-Identifier: GPL-2.0-or-later
// Native values actually used by meter drawing and getInfo, not a second
// wrapper computation. Sources and resistor currents independently checked.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const G=1/1000+1/1e8;
const cases=[
 {name:'negative DC',wf:0,amp:-3,bias:0,duty:.5,mean:-3,rms:3,min:-3,max:-3,frequency:0},
 {name:'offset sine',wf:1,amp:2,bias:1,duty:.5,mean:1,rms:Math.sqrt(3),min:-1,max:3,frequency:100},
 {name:'unipolar 25% square',wf:2,amp:2,bias:2,duty:.25,mean:1,rms:2,min:0,max:4,frequency:100},
];
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csMeterReadings==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,c)=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);
    const ids=['ProbeElm','AmmeterElm','WattmeterTrueElm'],names=[['OUT','REF'],['SUP','MID'],['REF','OUT','MID','OUT']];
    const modes=[{re:0,me:6},{me:1},{meter:1}];
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    for(let i=0;i<ids.length;i++){
     const p=await s.csConstructPreview(ids[i]);
     if(p.posts!==names[i].length||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native meter pin geometry mismatch');
     const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
     if(!e)throw Error('Missing native meter XML');
     const xy=e.getAttribute('x').trim().split(/\s+/).map(Number),dx=i*240;
     if(xy.length!==4||xy.some(v=>!Number.isFinite(v)))throw Error('Bad native element coordinates');
     e.setAttribute('x',xy.map((v,j)=>j%2?v:v+dx).join(' '));
     for(const [k,v] of Object.entries(modes[i]))e.setAttribute(k,String(v));
     parts.push(new w.XMLSerializer().serializeToString(e));
     p.coordinates.forEach(({x,y},j)=>parts.push(label(x+dx,y,names[i][j])));
    }
    parts.push(add('R','960 64 960 32',0,'wf="'+c.wf+'" fr="100" maxv="'+c.amp+'" bias="'+c.bias+'" dutyCycle="'+c.duty+'"'),label(960,64,'SUP'));
    parts.push(add('r','960 224 1024 224',0,'r="1000"'),label(960,224,'OUT'),label(1024,224,'REF'),add('g','960 400 960 416',0,''),label(960,400,'REF'));
    await s.importCircuit('<cir f="1" ts="0.000025" ic="10" cb="50" pb="50" vr="5">'+parts.join('')+'</cir>',false);
    const es=s.getElements(),res=es.find(e=>e.getType()==='ResistorElm');
    if(!res||ids.some(id=>!es.some(e=>e.getType()===id)))throw Error('Native display circuit import mismatch');
    const start=s.getTime(),state={samples:[],last:-Infinity,done:false,error:null};w.__display=state;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime()-start;if(t<=state.last)return;state.last=t;
      if(t<.05)return;
      const meters=s.csMeterReadings(),v=n=>s.getNodeVoltage(n);
      // Read settled meter values throughout two complete source periods.
      state.samples.push({t,sup:v('SUP'),out:v('OUT'),ref:v('REF'),current:res.getCurrent(),meters});
      if(t>=.07)state.done=true;if(state.samples.length>2000)throw Error('Sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__display?.done,null,{timeout:60000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__display;});
   const a=v.samples,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   const every=(type,fn)=>a.length>0&&a.every(r=>{const m=r.meters.find(x=>x.type===type);return !!m&&fn(m,r);});
   const checks={coverage:a.length>=500&&!v.error,errors:errors.length===0,source:a.every(r=>near(r.sup,r.out,.001)&&near(r.ref,0,.001)&&near(r.current,r.out/1000,1e-8)),
    excitation:near(Math.min(...a.map(r=>r.sup)),c.min,.002)&&near(Math.max(...a.map(r=>r.sup)),c.max,.002),
    probe:every('ProbeElm',m=>m.mode===6&&near(m.mean,c.mean,.025)&&near(m.rms,c.rms,.025)&&near(m.min,c.min,.002)&&near(m.max,c.max,.002)&&near(m.frequency,c.frequency,1)&&near(m.period,c.frequency?1/c.frequency:0,.0001)&&m.info.some(x=>x.startsWith('Freq ='))),
    ammeter:every('AmmeterElm',m=>m.mode===1&&near(m.rms,c.rms*G,.000025)&&near(m.selected,m.rms,1e-12)&&m.info.some(x=>x.startsWith('Irms ='))),
    wattmeter:every('WattmeterTrueElm',(m,r)=>m.mode===1&&near(m.instant,r.out*r.out*G,1e-7)&&near(m.mean,c.rms*c.rms*G,.0002)&&near(m.selected,m.mean,1e-12)),
    duty:c.name!=='unipolar 25% square'||every('ProbeElm',m=>near(m.dutyCycle,.25,.01)&&near(m.pulseWidth,.0025,.0001))};
   rows.push({...c,checks,expectedCurrentRmsA:c.rms*G,expectedMeanW:c.rms*c.rms*G,first:a[0],last:a.at(-1),samples:a.length,error:v.error,errors,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-meter-display.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
