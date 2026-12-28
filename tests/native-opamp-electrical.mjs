// SPDX-License-Identifier: GPL-2.0-or-later
// Native DC feedback and open-collector comparator, no hardware claims.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const A=100000;
const cases=[
 ...[-2,2].map(v=>({id:'OpAmpElm',mode:'follower',v,expected:v*A/(1+A)})),
 ...[-2,2].map(v=>({id:'OpAmpElm',mode:'noninverting',v,expected:2*v*A/(A+2)})),
 ...[-2,2].map(v=>({id:'OpAmpElm',mode:'inverting',v,expected:-v*A/(A+2)})),
 {id:'ComparatorElm',mode:'pullup',v:0,negative:1,expected:5*20/1020},
 {id:'ComparatorElm',mode:'pullup',v:1,negative:0,expected:5*1e10/(1e10+1000)}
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
    const p=await s.csConstructPreview(c.id),coords=p.coordinates;
    if(p.posts!==3||coords.some(c=>!c||!Number.isInteger(c.x)||!Number.isInteger(c.y)))throw Error('Analog pin configuration mismatch');
    const parts=[],add=(tag,xy,flags,attrs)=>'<'+tag+' x="'+xy+'" f="'+flags+'" '+attrs+'/>';
    const label=(x,y,nm)=>add('ln',[x,y,x+32,y].join(' '),0,'te="'+nm+'"');
    const rail=(x,name,v)=>parts.push(add('R',x+' 64 '+x+' 32',0,'wf="0" maxv="'+v+'"'),label(x,64,name));
    let ri=0;
    const resistor=(a,b,r=1000)=>{const x=512+ri++*144;parts.push(add('r',x+' 224 '+(x+64)+' 224',0,'r="'+r+'"'),label(x,224,a),label(x+64,224,b));};
    const minusName=c.mode==='follower'?'OUT':'MINUS',plusName=c.mode==='inverting'?'REF':'IN';
    coords.forEach(({x,y},i)=>parts.push(label(x,y,[minusName,plusName,'OUT'][i])));
    rail(512,'IN',c.v);
    if(c.mode==='pullup'){
     rail(656,'MINUS',c.negative);rail(800,'SUP',5);
     // Tie the non-inverting input to the independently driven signal.
     resistor('SUP','OUT');
    }else{
     resistor('OUT','REF');
     if(c.mode==='noninverting'){resistor('OUT','MINUS',10000);resistor('MINUS','REF',10000);}
     if(c.mode==='inverting'){resistor('IN','MINUS',10000);resistor('OUT','MINUS',10000);}
    }
    parts.push(add('g','960 400 960 416',0,''),label(960,400,'REF'));
    await s.importCircuit(p.xml.replace('</cir>',parts.join('')+'</cir>'),false);
    const es=s.getElements(),r=es.find(e=>e.getType()==='ResistorElm');
    if(!es.some(e=>e.getType()===c.id)||!r)throw Error('Analog circuit import mismatch');
    const start=s.getTime();w.__analog=null;
    s.ontimestep=()=>{if(w.__analog||s.getTime()-start<.003)return;
     const v=n=>s.getNodeVoltage(n);
     w.__analog={input:v('IN'),minus:v(minusName),plus:v(plusName),out:v('OUT'),ref:v('REF'),sup:c.mode==='pullup'?v('SUP'):null,current:r.getCurrent()};
    };s.setSimRunning(true);
   },c);
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__analog!==null,null,{timeout:30000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__analog;});
   const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t;
   const comparator=c.mode==='pullup',expectedCurrent=comparator?(5-c.expected)/1000:c.expected/1000;
   const checks={input:near(v.input,c.v,.001),ground:near(v.ref,0,.001),output:near(v.out,c.expected,.001),load:near(v.current,expectedCurrent,1e-6),pins:comparator?near(v.minus,c.negative,.001)&&near(v.plus,c.v,.001)&&near(v.sup,5,.001):near(v.plus-v.minus,v.out/A,1e-6),errors:errors.length===0};
   rows.push({...c,actual:v,checks,errors,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-opamp-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
