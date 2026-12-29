// SPDX-License-Identifier: GPL-2.0-or-later
// Dedicated native amplifier placement variants. Scope: settled small-signal/DC.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[
 ...[-2,2].flatMap(v=>[1,2].map(gain=>({id:'OpAmpSwapElm',v,gain}))),
 ...[0,2].flatMap(model=>[{v:-1,gain:1},{v:1,gain:1},{v:.5,gain:2}].map(c=>({...c,id:'OpAmpRealElm',model}))),
 ...[2,4,6].map(v=>({id:'NortonAmpElm',v})),
 ...[39000,82000].flatMap(biasR=>[-.02,0,.02].map(v=>({id:'OTAElm',v,biasR})))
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
    const p=await s.csConstructPreview(c.id),real=c.id==='OpAmpRealElm',ota=c.id==='OTAElm',norton=c.id==='NortonAmpElm';
    const names=real?['MINUS','PLUS','OUT','VP','VN']:ota?['PLUS','MINUS','DIODE','BIAS','OUT']:norton?['PLUS','MINUS','OUT']:['MINUS','PLUS','OUT'];
    if(p.posts!==names.length||p.coordinates.some(q=>!q||!Number.isInteger(q.x)||!Number.isInteger(q.y)))throw Error('Native amplifier pin mismatch');
    const doc=new w.DOMParser().parseFromString(p.xml,'application/xml'),e=doc.documentElement.querySelector(p.tag);
    if(!e)throw Error('Missing native amplifier XML');
    doc.documentElement.setAttribute('ts',real?'0.0000005':'0.000005');
    if(real){e.setAttribute('mt',String(c.model));e.setAttribute('slr','0.6');e.setAttribute('cl','0.0231');}
    if(ota){e.setAttribute('pv','9');e.setAttribute('nv','-9');}
    const parts=[],resNames=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    let src=0,ri=0;
    const rail=(n,v)=>{const x=800+src++*144;parts.push(add('R',x+' 64 '+x+' 32',0,'wf="0" maxv="'+v+'"'),label(x,64,n));};
    const resistor=(n,a,b,r)=>{const x=800+ri++*144;resNames.push(n);parts.push(add('r',x+' 400 '+(x+64)+' 400',0,'r="'+r+'"'),label(x,400,a),label(x+64,400,b));};
    p.coordinates.forEach(({x,y},i)=>parts.push(label(x,y,names[i])));
    rail('IN',c.v);
    if(ota){
     resistor('input','IN','PLUS',100);resistor('minus','REF','MINUS',100);
     resistor('diode','REF','DIODE',1000);resistor('bias','REF','BIAS',c.biasR);
     resistor('load','OUT','REF',1000);
    }else if(norton){
     resistor('input','IN','PLUS',10000);resistor('feedback','OUT','MINUS',10000);resistor('load','OUT','REF',10000);
    }else{
     resistor('input','IN','PLUS',100);resistor('feedback','OUT','MINUS',c.gain===1?1:10000);
     if(c.gain===2)resistor('gain','MINUS','REF',10000);
     resistor('load','OUT','REF',10000);
     if(real){rail('SP',12);rail('SN',-12);resistor('positive','SP','VP',1);resistor('negative','VN','SN',1);}
    }
    parts.push(add('g','704 640 704 656',0,''),label(704,640,'REF'));
    await s.importCircuit(new w.XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),device=es.find(e=>e.getType()===(c.id==='OpAmpSwapElm'?'OpAmpElm':c.id)),res=es.filter(e=>e.getType()==='ResistorElm');
    const el=new w.DOMParser().parseFromString(s.exportCircuit(),'application/xml').documentElement.querySelector(p.tag);
    if(!device||res.length!==resNames.length||!el)throw Error('Native amplifier import mismatch');
    const params=Object.fromEntries([...el.attributes].map(a=>[a.name,a.value]));
    const start=s.getTime(),state={rows:[],done:false,error:null,params};w.__ampVariant=state;
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime()-start;if(t<(real?.001:.0015))return;
      const v=n=>s.getNodeVoltage(n);
      const row={t,ref:v('REF'),input:v('IN'),plus:v('PLUS'),minus:v('MINUS'),out:v('OUT'),currents:Object.fromEntries(res.map((e,i)=>[resNames[i],e.getCurrent()])),...(real?{vp:v('VP'),vn:v('VN'),sp:v('SP'),sn:v('SN')}:ota?{diode:v('DIODE'),bias:v('BIAS')}:{})};
      if(![...Object.values(row).filter(x=>typeof x==='number'),...Object.values(row.currents)].every(Number.isFinite))throw Error('Nonfinite amplifier sample');
      state.rows.push(row);if(state.rows.length===20)state.done=true;
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__ampVariant?.done,null,{timeout:60000});
   const state=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__ampVariant;});
   const a=state.rows,p=state.params,near=(x,y,t)=>Number.isFinite(x)&&Math.abs(x-y)<=t;
   const real=c.id==='OpAmpRealElm',ota=c.id==='OTAElm',norton=c.id==='NortonAmpElm';
   const checks={coverage:a.length===20&&!state.error,errors:errors.length===0,supplies:a.every(r=>near(r.input,c.v,1e-8)&&near(r.ref,0,1e-8)),stable:a.length===20&&Math.max(...a.map(r=>r.out))-Math.min(...a.map(r=>r.out))<.002};
   let reference;
   if(ota){
    Object.assign(checks,{params:Number(p.pv)===9&&Number(p.nv)===-9,branches:a.every(r=>near(r.currents.input,(r.input-r.plus)/100,1e-8)&&near(r.currents.minus,-r.minus/100,1e-8)&&near(r.currents.diode,-r.diode/1000,1e-8)&&near(r.currents.bias,-r.bias/c.biasR,1e-8)&&near(r.currents.load,r.out/1000,1e-8)),
     bias:a.every(r=>r.bias< -6&&r.bias> -9&&r.currents.bias>0),
     transfer:a.every(r=>{const expected=r.currents.bias*Math.tanh((r.plus-r.minus)/(2*.025865));return near(r.currents.load,expected,Math.max(3e-6,Math.abs(expected)*.30))&&Math.abs(r.out)<1;})});
    reference='approximate differential-pair tanh law with finite beta/mirror allowance; not exact manufacturer gm';
   }else if(norton){
    Object.assign(checks,{branches:a.every(r=>near(r.currents.input,(r.input-r.plus)/10000,1e-8)&&near(r.currents.feedback,(r.out-r.minus)/10000,1e-8)&&near(r.currents.load,r.out/10000,1e-8)),
     transfer:a.every(r=>r.plus>.1&&r.plus<.8&&r.currents.input>0&&near(r.currents.feedback,r.currents.input,2e-6)&&r.out>0&&r.out<12&&near(r.out,6-100000*r.minus,.002))});
    reference='native unity current mirror with feedback; internal voltage opamp midpoint 6 V, gain 100000';
   }else{
    Object.assign(checks,{branches:a.every(r=>near(r.currents.input,(r.input-r.plus)/100,1e-8)&&near(r.currents.feedback,(r.out-r.minus)/(c.gain===1?1:10000),1e-8)&&near(r.currents.load,r.out/10000,1e-8)&&(c.gain!==2||near(r.currents.gain,r.minus/10000,1e-8)))});
    if(real){
     Object.assign(checks,{params:Number(p.mt)===c.model,transfer:a.every(r=>near(r.out,c.v*c.gain,.05)&&Math.abs(r.plus-r.minus)<.025),
      rails:a.every(r=>near(r.sp,12,1e-8)&&near(r.sn,-12,1e-8)&&near(r.currents.positive,r.sp-r.vp,1e-8)&&near(r.currents.negative,r.vn-r.sn,1e-8)&&r.currents.positive>0&&r.currents.negative>0&&r.currents.positive<.03&&r.currents.negative<.03),
      kcl:a.every(r=>near(r.currents.positive+r.currents.input,r.currents.negative+r.currents.load+(r.currents.gain??0),1e-7))});
     reference='closed-loop gain target, supply loading and terminal KCL; no manufacturer tolerance claim';
    }else{
     const expected=c.v*c.gain*100000/(100000+c.gain);
     Object.assign(checks,{params:(Number(p.f??0)&1)===1&&Number(p.ga)===100000,transfer:a.every(r=>near(r.out,expected,.001)&&near(r.out,100000*(r.plus-r.minus),1e-6)&&near(r.currents.input,0,1e-8))});
     reference={expected};
    }
   }
   rows.push({...c,checks,reference,actual:a.at(-1),pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-amplifier-variants.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
