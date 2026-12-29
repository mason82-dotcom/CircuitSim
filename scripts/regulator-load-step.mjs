// SPDX-License-Identifier: GPL-2.0-or-later
// Target-only dynamic test. One continuous simulation, no circuit re-import at edges.
import {inspectCandidate,makeRegulatorCase,summarizeTrace} from './regulator-validation.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
const finite=v=>typeof v==='number'&&Number.isFinite(v);
export function makeLoadStepCase(text,report,{inputV,stepFactor=1}={}){
 const x=inspectCandidate(text,report);
 const base=makeRegulatorCase(text,report,{inputV:inputV??x.originalV,stepFactor});
 const y=Math.ceil(x.coordMax/16)*16+128;
 need(y<=999800,'Kein Platz für dynamische Prüflast');
 // Pinned AnalogSwitchElm: horizontal 64 px, control post midpoint +16 px.
 // Its on/off resistances are the entire extra load, not an ideal zero-ohm switch.
 const extra=['159 96 '+y+' 160 '+y+' 0 100 1000 2.5',
  '207 96 '+y+' 64 '+y+' 0 '+x.names.outputNode,
  '207 160 '+y+' 192 '+y+' 0 '+x.names.groundNode,
  '418 128 '+(y+16)+' 128 '+(y+48)+' 0 0 40 5 0 0 0.5 LOAD_STEP'];
 return {...base,id:'loadstep_V'+base.inputV+'_dt'+stepFactor,
  loadIndex:base.expected.length,lowOhm:1000,highOhm:100,
  startS:.05,onS:.06,offS:.08,endS:.10,
  expected:[...base.expected,{type:'AnalogSwitchElm'},{type:'LabeledNodeElm',label:x.names.outputNode},{type:'LabeledNodeElm',label:x.names.groundNode},{type:'ExtVoltageElm'}],
  circuit:base.circuit+extra.join('\n')+'\n'};
}
// Samples: [seconds, Vin, Vout, ground, added load A, actual control V].
export function summarizeLoadStep(samples,test){
 const {startS,onS,offS,endS,maxStep,lowOhm,highOhm}=test;
 need([startS,onS,offS,endS,maxStep,lowOhm,highOhm].every(finite)&&startS<onS&&onS<offS&&offS<endS&&maxStep>0&&lowOhm>highOhm&&highOhm>0,'Ungültiger Lastsprungplan');
 need(Array.isArray(samples)&&samples.length>=2&&samples.length<=200000&&samples.every(s=>Array.isArray(s)&&s.length===6&&s.every(finite)),'Ungültige Lastsprungmessreihe');
 const eps=maxStep*1.001;
 let stepOK=true,inputOK=true,groundOK=true,controlOK=true,currentOK=true;
 let phase=-1,phaseOrder=true;const edges=[];let min=Infinity,max=-Infinity;
 const currentDiagnostics={failureCount:0,maxResidualA:0,examples:[]};
 for(let i=0;i<samples.length;i++){
  const [t,vin,vout,gnd,current,control]=samples[i];
  if(i){const dt=t-samples[i-1][0];need(dt>0,'Nicht streng monotone Zeit');if(dt>eps)stepOK=false;}
  inputOK&&=Math.abs(vin-test.inputV)<=.01;groundOK&&=Math.abs(gnd)<=.001;
  min=Math.min(min,vout);max=Math.max(max,vout);
  const low=Math.abs(control)<=.01,high=Math.abs(control-5)<=.01;
  controlOK&&=low||high;
  const next=high?1:(phase===1||phase===2?2:0);
  if(next!==phase){if(next!==phase+1)phaseOrder=false;phase=next;edges.push(t);}
  // Do not excuse bad branch current even at a transition: current and
  // control must describe the same completed solver step.
  const expected=vout/(high?highOhm:lowOhm);
  const residual=Math.abs(current-expected),tolerance=Math.max(1e-7,Math.abs(expected)*.001);
  currentDiagnostics.maxResidualA=Math.max(currentDiagnostics.maxResidualA,residual);
  if(residual>tolerance){
   currentOK=false;currentDiagnostics.failureCount++;
   if(currentDiagnostics.examples.length<12)currentDiagnostics.examples.push({index:i,t,vout,control,current,expected,residual,tolerance,previousControl:i?samples[i-1][5]:null});
  }
 }
 const timing=phaseOrder&&edges.length===3&&Math.abs(edges[1]-onS)<=3*eps&&Math.abs(edges[2]-offS)<=3*eps;
 const coverage=samples[0][0]>=startS-eps&&samples[0][0]<=startS+eps&&samples.at(-1)[0]>=endS-eps&&samples.at(-1)[0]<=endS+eps;
 const checks={step:stepOK,input:inputOK,ground:groundOK,control:controlOK,current:currentOK,timing,coverage};
 const phases=[];
 for(const [name,a,b,loadOhm] of [['baseline',startS,onS,lowOhm],['loaded',onS+.01,offS,highOhm],['recovered',offS+.01,endS,lowOhm]]){
  const window=samples.filter(s=>s[0]>=a&&s[0]<b).map(s=>s.slice(0,5));
  if(window.length<2||window[0][0]>a+eps||window.at(-1)[0]<b-eps){checks.phaseCoverage=false;continue;}
  const summary=summarizeTrace(window,{...test,loadOhm},{windowS:b-a-2*eps});
  phases.push({name,...summary});
 }
 checks.phaseCoverage=checks.phaseCoverage!==false&&phases.length===3&&phases.every(p=>p.measurementStatus==='PASS');
 const measurementStatus=Object.values(checks).every(Boolean)?'PASS':'FAIL';
 const recovery=(edge,end)=>{
  const segment=samples.filter(s=>s[0]>=edge&&s[0]<end);
  if(!segment.length||segment.at(-1)[2]<4.75||segment.at(-1)[2]>5.25)return null;
  let last=-1;for(let i=0;i<segment.length;i++)if(segment[i][2]<4.75||segment[i][2]>5.25)last=i;
  return last<0?0:segment[last+1][0]-edge;
 };
 const recoveryS=timing?[recovery(edges[1],edges[2]),recovery(edges[2],endS)]:[null,null];
 const target={steady:phases.length===3&&phases.every(p=>p.targetStatus==='PASS'),transient:min>=4.5&&max<=5.5,recovery:recoveryS.every(v=>v!==null&&v<=.01)};
 return {measurementStatus,targetStatus:measurementStatus!=='PASS'?'NOT_EVALUATED':Object.values(target).every(Boolean)?'PASS':'FAIL',checks,target,phases,currentDiagnostics,edgesS:edges.slice(1),recoveryS,minV:min,maxV:max,sampleCount:samples.length};
}
export function compareLoadStepRefinement(coarse,fine){
 if(coarse?.measurementStatus!=='PASS'||fine?.measurementStatus!=='PASS')return {status:'NOT_EVALUATED'};
 const peakDeltaV=Math.max(Math.abs(coarse.minV-fine.minV),Math.abs(coarse.maxV-fine.maxV));
 const meanDeltaV=Math.max(...coarse.phases.map((p,i)=>Math.abs(p.meanV-fine.phases[i].meanV)));
 const recoveryDeltaS=coarse.recoveryS.every((v,i)=>v!==null&&fine.recoveryS[i]!==null)?Math.max(...coarse.recoveryS.map((v,i)=>Math.abs(v-fine.recoveryS[i]))):null;
 return {status:peakDeltaV<=.05&&meanDeltaV<=.01&&recoveryDeltaS!==null&&recoveryDeltaS<=.001?'PASS':'FAIL',peakDeltaV,meanDeltaV,recoveryDeltaS};
}
export async function measureLoadStep(page,url,test,{timeoutMs=120000}={}){
 const errors=[],onError=e=>errors.push(String(e.message??e)),onDialog=d=>{errors.push(d.message());d.dismiss().catch(()=>{});};
 page.on('pageerror',onError);page.on('dialog',onDialog);
 try{
  await page.goto(url,{timeout:30000});
  await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.getElements==='function',null,{timeout:30000});
  await page.locator('#frame').evaluate(async(frame,test)=>{
   const w=frame.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);await s.importCircuit(test.circuit,false);
   const es=s.getElements();
   if(es.length!==test.expected.length||!es.every((e,i)=>e.getType()===test.expected[i].type&&(!test.expected[i].label||e.getLabelName?.()===test.expected[i].label)))throw Error('Dynamischer Engine-Import abweichend');
   const load=es[test.loadIndex],state={samples:[],start:s.getTime(),phase:0,last:null,done:false,failed:null};
   w.__loadStepValidation=state;s.setExtVoltage('LOAD_STEP',0);
   s.ontimestep=()=>{
    if(state.done)return;
    const t=s.getTime()-state.start;
    if(t<test.startS)return;
    if(state.last!==null&&t<=state.last){if(t<state.last){state.failed='Zeit rückläufig';state.done=true;}return;}
    const g=s.getNodeVoltage(test.names.groundNode);
    const row=[t,s.getNodeVoltage(test.names.inputNode)-g,s.getNodeVoltage(test.names.outputNode)-g,g,load.getCurrent(),load.getVoltage(2)-g];
    if(!row.every(Number.isFinite)){state.failed='Nicht endlicher Messwert';state.done=true;return;}
    state.samples.push(row);state.last=t;
    if(state.samples.length>=200000){state.failed='Messpunktlimit';state.done=true;return;}
    // Change the external source only after recording the completed step.
    if(state.phase===0&&t>=test.onS){s.setExtVoltage('LOAD_STEP',5);state.phase=1;}
    if(state.phase===1&&t>=test.offS){s.setExtVoltage('LOAD_STEP',0);state.phase=2;}
    if(t>=test.endS)state.done=true;
   };
   s.setSimRunning(true);
  },test);
  await page.waitForFunction(()=>document.querySelector('#frame')?.contentWindow?.__loadStepValidation?.done,null,{timeout:timeoutMs});
  const state=await page.locator('#frame').evaluate(frame=>{const s=frame.contentWindow.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;return frame.contentWindow.__loadStepValidation;});
  if(state.failed||errors.length)throw Error(state.failed??errors.join('; '));
  return {...summarizeLoadStep(state.samples,test),samples:state.samples};
 }finally{await page.locator('#frame').evaluate(frame=>{const s=frame.contentWindow.CircuitJS1;if(s){s.setSimRunning(false);s.ontimestep=null;}}).catch(()=>{});page.off('pageerror',onError);page.off('dialog',onDialog);}
}
