// SPDX-License-Identifier: GPL-2.0-or-later
// Native relay and DC motor terminal measurements, not hardware tests.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[
 {id:'RelayElm',phases:[{v:0,t:.1,on:false},{v:2,t:.1,on:true},{v:.35,t:.1,on:true},{v:0,t:.1,on:false}]},
 ...[-5,5].map(v=>({id:'DCMotorElm',phases:[{v,t:5}]}))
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
    const p=await s.csConstructPreview(c.id),relay=c.id==='RelayElm';
    if(p.posts!==(relay?5:2)||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native pin geometry mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml');
    const element=doc.documentElement.querySelector(p.tag);
    if(!element)throw Error('Missing native element XML');
    // Keep the default model: verify the source-derived parameters explicitly.
    if(relay&&element.getAttribute('mo')!=='default')throw Error('Unexpected relay default model');
    if(!relay){for(const [k,value] of Object.entries({in:.5,rs:1,k:.15,kb:.15,j:.02,b:.05,gr:1,ta:0})){if(Number(element.getAttribute(k))!==value||!element.hasAttribute(k))throw Error('Unexpected motor default '+k);}}
    doc.documentElement.setAttribute('ts',relay?'0.00005':'0.0005');
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const ext=(x,name)=>parts.push(add('ExtVoltage',x+' 64 '+x+' 32',0,'wf="1" maxv="0" nm="'+name+'"'),label(x,64,name));
    const resistor=(x,a,b,r)=>parts.push(add('r',x+' 224 '+(x+64)+' 224',0,'r="'+r+'"'),label(x,224,a),label(x+64,224,b));
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,(relay?['COM','NC','NO','SUP','REF']:['MOTOR','REF'])[i])));
    ext(512,'SUP');
    if(relay){
     parts.push(add('R','656 64 656 32',0,'wf="0" maxv="5"'),label(656,64,'COM'));
     resistor(512,'NC','REF',1000);resistor(656,'NO','REF',1000);
    }else resistor(512,'SUP','MOTOR',1);
    parts.push(add('g','960 400 960 416',0,''),label(960,400,'REF'));
    const xml=new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>');
    await s.importCircuit(xml,false);
    const es=s.getElements(),device=es.find(e=>e.getType()===c.id),res=es.filter(e=>e.getType()==='ResistorElm');
    if(!device||res.length!==(relay?2:1))throw Error('Native electromechanical import mismatch');
    let index=0,start=s.getTime(),last=start;
    const state={rows:[],done:false,error:null};w.__electromech=state;
    s.setExtVoltage('SUP',c.phases[0].v);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime();if(t<=last)return;last=t;
      if(t-start<c.phases[index].t)return;
      const v=n=>s.getNodeVoltage(n);
      state.rows.push({index,time:t,supply:v('SUP'),ref:v('REF'),deviceCurrent:device.getCurrent(),currents:res.map(r=>r.getCurrent()),nodes:relay?[v('COM'),v('NC'),v('NO')]:[v('MOTOR')]});
      index++;if(index===c.phases.length){state.done=true;return;}start=t;s.setExtVoltage('SUP',c.phases[index].v);
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__electromech?.done,null,{timeout:90000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__electromech;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   for(const a of v.rows){
    const p=c.phases[a.index],checks={supply:near(a.supply,p.v,.001),ground:near(a.ref,0,.001)};
    let expected;
    if(c.id==='RelayElm'){
     // 20 ohm coil, 0.2 H -> 10 ms time constant, sample at 100 ms.
     // 0.35 V -> 17.5 mA between pickup 20 and dropout 15 mA.
     expected={coilA:p.v/20,on:p.on};
     Object.assign(checks,{coil:near(a.deviceCurrent,expected.coilA,.00002),common:near(a.nodes[0],5,.001),
      nc:p.on?Math.abs(a.nodes[1])<.01:near(a.nodes[1],5,.002),no:p.on?near(a.nodes[2],5,.002):Math.abs(a.nodes[2])<.01,
      branches:a.currents.every((i,j)=>near(i,a.nodes[j+1]/1000,1e-7))});
    }else{
     // Rtotal=2 ohms, Ke*Kt/b=.45 ohms. DC no-load steady state.
     const i=p.v/2.45;
     expected={branchA:i,motorV:p.v-i};
     Object.assign(checks,{branch:near(a.currents[0],i,.005),terminal:near(a.nodes[0],expected.motorV,.005),kvl:near(a.currents[0],a.supply-a.nodes[0],1e-7),device:near(Math.abs(a.deviceCurrent),Math.abs(a.currents[0]),1e-5)});
    }
    rows.push({id:c.id,phase:p,expected,actual:a,checks,pass:Object.values(checks).every(Boolean)&&!v.error&&errors.length===0});
   }
   if(v.error||v.rows.length!==c.phases.length||errors.length)rows.push({id:c.id,pass:false,error:v.error??'Incomplete phases or browser errors',errors});
  }catch(e){rows.push({id:c.id,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
 }
}finally{
 const expected=cases.reduce((n,c)=>n+c.phases.length,0),pass=rows.length===expected&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-electromechanical-electrical.json',JSON.stringify({pass,expected,rows,blocked},null,2));await browser.close();
 console.log(JSON.stringify({expected,passed:rows.filter(r=>r.pass).length,failed:rows.filter(r=>!r.pass)}));
 if(!pass)process.exitCode=1;
}
