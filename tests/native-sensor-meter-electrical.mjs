// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {ntcResistance,ldrResistance} from '../web/native-sensor-reference.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[
 ...[25,50,75].map(t=>({id:'ThermistorNTCElm',mode:'divider',attrs:{r25:10000,r50:3605,mnt:0,mxt:100,ps:t/100},expectedR:ntcResistance(t),temperatureC:t})),
 ...[.1,.5,.9].map(p=>({id:'LDRElm',mode:'divider',attrs:{ps:p},expectedR:ldrResistance(p).resistance,lux:ldrResistance(p).lux})),
 {id:'ProbeElm',mode:'divider',attrs:{re:1e7,me:0},expectedR:1e7},
 {id:'AmmeterElm',mode:'series',attrs:{me:0},supply:5},
 {id:'OhmMeterElm',mode:'ohm',attrs:{cu:.001},expectedR:1000},
 {id:'WattmeterTrueElm',mode:'watt',attrs:{meter:0},supply:5},
 {id:'WattmeterTrueElm',mode:'watt-ac',attrs:{meter:0},supply:5}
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
    const p=await s.csConstructPreview(c.id),watt=c.mode.startsWith('watt');
    if(p.posts!==(watt?4:2)||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native sensor/meter geometry mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Native preview missing');
    for(const [k,v] of Object.entries(c.attrs))e.setAttribute(k,String(v));
    doc.documentElement.setAttribute('ts','0.000025');
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const names=watt?['REF','OUT','SUP','OUT']:c.mode==='series'?['SUP','OUT']:c.mode==='ohm'?['REF','OUT']:['OUT','REF'];
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,names[i])));
    if(c.mode!=='ohm'){
     const ac=c.mode==='watt-ac';
     parts.push(add('R','512 64 512 32',0,'wf="'+(ac?1:0)+'" fr="100" maxv="5"'),label(512,64,'SUP'));
    }
    const a=c.mode==='divider'?'SUP':'OUT',b=c.mode==='divider'?'OUT':'REF';
    parts.push(add('r','512 224 576 224',0,'r="1000"'),label(512,224,a),label(576,224,b),add('g','960 400 960 416',0,''),label(960,400,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()===c.id),res=es.find(e=>e.getType()==='ResistorElm');
    if(!device||!res)throw Error('Native sensor/meter import mismatch');
    const start=s.getTime(),state={samples:[],last:-Infinity,done:false,error:null};w.__sensorMeter=state;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime()-start;if(t<=state.last)return;state.last=t;
      const ac=c.mode==='watt-ac';if(t<(ac?.02:.003))return;
      const v=n=>s.getNodeVoltage(n);
      const row=[t,c.mode==='ohm'?0:v('SUP'),v('OUT'),v('REF'),res.getCurrent(),device.getCurrent(),device.getVoltageDiff(),device.getVoltage(0),device.getVoltage(1)];
      if(!row.every(Number.isFinite))throw Error('Nonfinite meter reading');
      state.samples.push(row);if(t>=(ac?.04:.004))state.done=true;
      if(state.samples.length>5000)throw Error('Sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__sensorMeter?.done,null,{timeout:45000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__sensorMeter;});
   const a=v.samples,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   const checks={coverage:a.length>=20&&!v.error,ground:a.every(r=>near(r[3],0,.001)),errors:errors.length===0};
   let evidence;
   if(c.mode==='divider'){
    const expectedI=5/(1000+c.expectedR),expectedV=expectedI*c.expectedR;
    Object.assign(checks,{supply:a.every(r=>near(r[1],5,.001)),voltage:a.every(r=>near(r[2],expectedV,.001)&&near(r[6],expectedV,.001)),branch:a.every(r=>near(r[4],expectedI,1e-8)&&near(r[5],expectedI,1e-8))});
    evidence={expectedI,expectedV,actualV:a.at(-1)?.[2],actualI:a.at(-1)?.[5],actualR:a.at(-1)?.[6]/a.at(-1)?.[5]};
   }else if(c.mode==='ohm'){
    Object.assign(checks,{current:a.every(r=>near(r[4],.001,1e-8)&&near(r[5],.001,1e-8)),voltage:a.every(r=>near(r[2],1,.001)),resistance:a.every(r=>near(Math.abs(r[6]/r[5]),1000,.001))});
    evidence={expectedR:1000,actualR:Math.abs(a.at(-1)?.[6]/a.at(-1)?.[5])};
   }else{
    // The true wattmeter's 100 Mohm potential coil is downstream of its
    // current coil. Measured total current includes both parallel branches.
    const conductance=1/1000+(c.mode.startsWith('watt')?1/1e8:0);
    Object.assign(checks,{branch:a.every(r=>near(r[2],r[1],.001)&&near(r[4],r[2]/1000,1e-8)&&near(r[5],r[2]*conductance,1e-8))});
    if(c.mode==='series')Object.assign(checks,{supply:a.every(r=>near(r[1],5,.001)),burden:a.every(r=>near(r[7]-r[8],0,1e-8)),current:a.every(r=>near(r[5],.005,1e-8))});
    else{
     checks.instantaneousPower=a.every(r=>near(r[6],r[2],.001)&&near(r[6]*r[5],r[2]**2*conductance,1e-7));
     let energy=0;for(let i=1;i<a.length;i++){const p=a[i-1],q=a[i];energy+=(p[6]*p[5]+q[6]*q[5])*(q[0]-p[0])/2;}
     const mean=energy/(a.at(-1)[0]-a[0][0]),expected=(c.mode==='watt-ac'?12.5:25)*conductance;
     checks.meanPower=near(mean,expected,.0001);
     if(c.mode==='watt-ac')checks.excitation=Math.max(...a.map(r=>r[1]))>4.99&&Math.min(...a.map(r=>r[1]))< -4.99;
     else checks.supply=a.every(r=>near(r[1],5,.001));
     evidence={meanPowerW:mean,expectedPowerW:expected,potentialCoilOhm:1e8,maxCurrentResidualA:Math.max(...a.map(r=>Math.abs(r[5]-r[2]*conductance))),maxPowerResidualW:Math.max(...a.map(r=>Math.abs(r[6]*r[5]-r[2]**2*conductance)))};
    }
   }
   rows.push({...c,checks,evidence,samples:a.length,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-sensor-meter-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
