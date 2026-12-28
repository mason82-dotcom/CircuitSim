// SPDX-License-Identifier: GPL-2.0-or-later
// Observe every accepted solver step at a switch state transition; no edge exclusions.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const cases=[{dt:2.5e-6,flags:0},{dt:1.25e-6,flags:0}];
const bench=dt=>['$ 1 '+dt+' 10 50 5 50','159 96 160 160 160 0 100 1000 2.5','R 96 160 96 128 0 0 40 5 0 0 0.5','g 160 160 160 176 0','418 128 176 128 208 0 0 40 5 0 0 0.5 LOAD_STEP'].join('\n')+'\n';
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/');
   await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.getElements==='function'&&!document.querySelector('#run')?.disabled);
   const frame=page.locator('#frame');
   await frame.evaluate(async(f,text)=>{
    const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);await s.importCircuit(text,false);
    const es=s.getElements(),sw=es.find(e=>e.getType()==='AnalogSwitchElm');if(!sw)throw Error('Missing native switch');
    const start=s.getTime(),state={samples:[],last:-Infinity,phase:0,done:false,error:null};w.__switch=state;
    s.setExtVoltage('LOAD_STEP',0);
    s.ontimestep=()=>{
     if(state.done)return;
     try{
      const t=s.getTime()-start;if(t<=state.last)return;state.last=t;
      if(t<.0005)return;
      const row=[t,sw.getVoltage(0),sw.getVoltage(1),sw.getVoltage(2),sw.getCurrent()];
      if(!row.every(Number.isFinite))throw Error('Nonfinite switch reading');state.samples.push(row);
      if(state.phase===0&&t>=.001){state.phase=1;s.setExtVoltage('LOAD_STEP',5);}
      if(state.phase===1&&t>=.002){state.phase=2;s.setExtVoltage('LOAD_STEP',0);}
      if(t>=.003)state.done=true;
      if(state.samples.length>5000)throw Error('Sample limit');
     }catch(e){state.error=String(e.message??e);state.done=true;}
    };s.setSimRunning(true);
   },bench(c.dt));
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__switch?.done,null,{timeout:30000});
   const v=await frame.evaluate(f=>{const w=f.contentWindow;w.CircuitJS1.setSimRunning(false);w.CircuitJS1.ontimestep=null;return w.__switch;});
   let maxResidual=0,previous=null,edges=[],bad=[],rail=true,step=true;
   for(const [t,p,n,ctrl,current] of v.samples){
    const high=ctrl>2.5,expected=(p-n)/(high?100:1000),residual=Math.abs(current-expected);
    maxResidual=Math.max(maxResidual,residual);rail&&=Math.abs(p-5)<.001&&Math.abs(n)<.001&&(Math.abs(ctrl)<.001||Math.abs(ctrl-5)<.001);
    if(previous){step&&=t>previous.t&&t-previous.t<=c.dt*1.001;if(high!==previous.high)edges.push({t,high});}
    if(residual>Math.max(1e-7,Math.abs(expected)*.001)&&bad.length<12)bad.push({t,p,n,ctrl,current,expected,residual});
    previous={t,high};
   }
   const checks={rail,step,current:bad.length===0,edges:edges.length===2&&edges[0].high&&!edges[1].high&&Math.abs(edges[0].t-.001)<3*c.dt&&Math.abs(edges[1].t-.002)<3*c.dt,coverage:v.samples.length>500&&!v.error,errors:errors.length===0};
   rows.push({...c,checks,edges,maxResidualA:maxResidual,bad,samples:v.samples.length,error:v.error,errors,pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({...c,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify(rows.at(-1)));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-switch-electrical.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
