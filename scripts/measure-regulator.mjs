// SPDX-License-Identifier: GPL-2.0-or-later
// Shared Playwright measurement; each case uses a fresh page and circuit import.
import {summarizeTrace} from './regulator-validation.mjs';
export async function measureRegulator(page,url,test,{settleS=.05,windowS=.02,timeoutMs=90000}={}){
 const errors=[],onError=e=>errors.push(String(e.message??e)),onDialog=d=>{errors.push(d.message());d.dismiss().catch(()=>{});};
 page.on('pageerror',onError);page.on('dialog',onDialog);
 try{
  await page.goto(url,{timeout:30000});
  await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.getElements==='function',null,{timeout:30000});
  await page.locator('#frame').evaluate(async(frame,{test,settleS,windowS})=>{
   const s=frame.contentWindow.CircuitJS1;s.setSimRunning(false);await s.importCircuit(test.circuit,false);
   const es=s.getElements();
   if(es.length!==test.expected.length||!es.every((e,i)=>e.getType()===test.expected[i].type&&(!test.expected[i].label||e.getLabelName?.()===test.expected[i].label)))throw Error('Engine-Import weicht vom Prüfkandidaten ab');
   const state={samples:[],last:null,failed:null,done:false,start:s.getTime()};
   frame.contentWindow.__regulatorValidation=state;
   s.ontimestep=()=>{
    if(state.done)return;
    const t=s.getTime()-state.start;
    if(t<settleS)return;
    if(state.last!==null&&t<=state.last){if(t<state.last){state.failed='Zeit rückläufig';state.done=true;}return;}
    const g=s.getNodeVoltage(test.names.groundNode),v=s.getNodeVoltage(test.names.inputNode)-g,o=s.getNodeVoltage(test.names.outputNode)-g,i=test.loadIndex===null?null:es[test.loadIndex].getCurrent();
    if(![t,g,v,o].every(Number.isFinite)||(i!==null&&!Number.isFinite(i))){state.failed='Nicht endlicher Engine-Messwert';state.done=true;return;}
    state.last=t;state.samples.push([t,v,o,g,i]);
    if(state.samples.length>=200000){state.failed='Messpunktlimit';state.done=true;}
    if(t>=settleS+windowS)state.done=true;
   };
   s.setSimRunning(true);
  },{test,settleS,windowS});
  await page.waitForFunction(()=>document.querySelector('#frame')?.contentWindow?.__regulatorValidation?.done,null,{timeout:timeoutMs});
  const state=await page.locator('#frame').evaluate(frame=>{const s=frame.contentWindow.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;return frame.contentWindow.__regulatorValidation;});
  if(state.failed||errors.length)throw Error(state.failed??errors.join('; '));
  return {...summarizeTrace(state.samples,test,{windowS}),simulationStartS:state.start,settleS,windowS,samples:state.samples};
 }finally{await page.locator('#frame').evaluate(frame=>{const s=frame.contentWindow.CircuitJS1;if(s){s.setSimRunning(false);s.ontimestep=null;}}).catch(()=>{});page.off('pageerror',onError);page.off('dialog',onDialog);}
}
