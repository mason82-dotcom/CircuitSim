// SPDX-License-Identifier: GPL-2.0-or-later
// Scope: original built-in composite models, not manufacturer certification.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[...([8,12,16].map(supply=>({id:'SubcircuitElm:~LM317-v2',model:'~LM317-v2',supply}))),...([5,8,12].map(supply=>({id:'SubcircuitElm:~TL431',model:'~TL431',supply})))];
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
    const p=await s.csConstructPreview(c.id),lm=c.model==='~LM317-v2';
    if(p.posts!==3||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native reference IC pin mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    if(e.getAttribute('mo')!==c.model)throw Error('Built-in model selection mismatch');
    doc.documentElement.setAttribute('ts','0.0000025');
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const res=(x,a,b,r)=>parts.push(add('r',x+' 384 '+(x+64)+' 384',0,'r="'+r+'"'),label(x,384,a),label(x+64,384,b));
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,(lm?['ADJ','IN','OUT']:['REF','OUT','OUT'])[i])));
    parts.push(add('R','640 64 640 32',0,'wf="0" maxv="'+c.supply+'"'),label(640,64,'SUP'));
    res(640,'SUP','IN',1);
    if(lm){res(784,'OUT','ADJ',240);res(928,'ADJ','REF',720);res(1072,'OUT','REF',1000);}
    else res(784,'IN','OUT',1000);
    parts.push(add('g','544 640 544 656',0,''),label(544,640,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()==='SubcircuitElm'),rs=es.filter(e=>e.getType()==='ResistorElm');
    const el=new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml').documentElement.querySelector(p.tag);
    if(!device||rs.length!==(lm?4:2)||el?.getAttribute('mo')!==c.model)throw Error('Native reference IC import mismatch');
    const start=s.getTime(),state={rows:[],last:start,done:false,error:null};w.__refIC=state;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime();if(t<=state.last)return;state.last=t;
      if(t-start<.009)return;
      const v=n=>s.getNodeVoltage(n),row={t:t-start,supply:v('SUP'),input:v('IN'),out:v('OUT'),adj:lm?v('ADJ'):0,ref:v('REF'),currents:rs.map(r=>r.getCurrent())};
      if(!Object.values(row).flat().every(Number.isFinite))throw Error('Nonfinite regulator sample');
      state.rows.push(row);if(t-start>=.010)state.done=true;if(state.rows.length>2000)throw Error('Sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__refIC?.done,null,{timeout:90000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__refIC;});
   const a=v.rows,lm=c.model==='~LM317-v2',near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   const checks={coverage:a.length>=300&&!v.error,source:a.every(r=>near(r.supply,c.supply,.001)&&near(r.ref,0,1e-8)&&near(r.currents[0],r.supply-r.input,1e-8)),
    target:a.every(r=>lm?r.out-r.adj>=1.15&&r.out-r.adj<=1.35&&r.out>=4.6&&r.out<=5.6:r.out>=2.3&&r.out<=2.7),
    branches:a.every(r=>lm?near(r.currents[1],(r.out-r.adj)/240,1e-8)&&near(r.currents[2],r.adj/720,1e-8)&&near(r.currents[3],r.out/1000,1e-8)&&r.currents[0]>0:near(r.currents[1],(r.input-r.out)/1000,1e-8)&&near(r.currents[0],r.currents[1],1e-8)&&r.currents[1]>.001),
    stable:Math.max(...a.map(r=>r.out))-Math.min(...a.map(r=>r.out))<.02,errors:errors.length===0};
   rows.push({...c,checks,first:a[0],last:a.at(-1),samples:a.length,error:v.error,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-reference-ics.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
