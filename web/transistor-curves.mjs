// SPDX-License-Identifier: GPL-2.0-or-later
import {normalizeModel,makeTransistorBench} from './transistor-models.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
const finite=v=>typeof v==='number'&&Number.isFinite(v);
function axis(start,end,count){need([start,end,count].every(finite)&&end>start&&Number.isInteger(count)&&count>=2&&count<=51,'Ungültige Kennlinienachse');return Array.from({length:count},(_,i)=>start+(end-start)*i/(count-1));}
export function curvePlan(id,parameters={},options={},config={}){
 const m=normalizeModel(id,parameters,options),bjt=m.family.kind==='bjt',vt=m.parameters.VT;
 const mode=config.mode??'transfer';need(['transfer','output'].includes(mode),'Unbekannte Kennlinie');
 const drives=mode==='transfer'?axis(config.start??(bjt?0:Math.min(0,vt-1)),config.end??(bjt?3:m.family.kind==='jfet'?0:Math.max(0,vt+2)),config.count??11):(config.drives??(bjt?[.6,1,2]:m.family.kind==='jfet'?[vt,vt/2,0]:[vt,vt+1,vt+2]));
 need(Array.isArray(drives)&&drives.length>=1&&drives.length<=51&&drives.every(finite)&&new Set(drives).size===drives.length,'Ungültige Steuerspannungen');
 const supplies=mode==='output'?axis(config.start??0,config.end??5,config.count??11):[config.supplyV??5];
 need(drives.length*supplies.length<=153,'Zu viele Prüfpunkte');
 const loadOhm=config.loadOhm??1000,driveOhm=config.driveOhm??(bjt?10000:1000);
 return drives.flatMap((driveV,series)=>supplies.map((supplyV,i)=>{
  const bench=makeTransistorBench(id,parameters,options,'on',{driveV,supplyV,loadOhm,driveOhm},config.displayName??null);
  return {index:mode==='transfer'?series:series*supplies.length+i,series:mode==='transfer'?0:series,bench,mode};
 }));
}
// Signed node values and measured branch currents. Independent resistor
// checks and settled-window checks precede any reported curve point.
export function evaluatePoint(point,samples){
 const b=point.bench,s=b.family.polarity;
 need(Array.isArray(samples)&&samples.length>=5&&samples.length<=10000&&samples.every(a=>Array.isArray(a)&&a.length===8&&a.every(finite)),'Ungültige Kennlinienmessung');
 let timeOK=true,sourceOK=true,kclOK=true,groundOK=true;
 let previous=-Infinity,minI=Infinity,maxI=-Infinity,minV=Infinity,maxV=-Infinity,minSupply=Infinity,maxSupply=-Infinity,minDrive=Infinity,maxDrive=-Infinity;
 for(const [t,sup,drive,out,ctrl,ref,loadI,driveI] of samples){
  timeOK&&=t>previous;previous=t;
  sourceOK&&=Math.abs(sup-b.supplyV)<=.001&&Math.abs(drive-b.driveV)<=.001;
  minSupply=Math.min(minSupply,sup);maxSupply=Math.max(maxSupply,sup);minDrive=Math.min(minDrive,drive);maxDrive=Math.max(maxDrive,drive);
  groundOK&&=Math.abs(ref)<=.001;
  kclOK&&=Math.abs(loadI-(sup-out)/b.loadOhm)<=1e-7&&Math.abs(driveI-(drive-ctrl)/b.driveOhm)<=1e-7;
  minI=Math.min(minI,s*loadI);maxI=Math.max(maxI,s*loadI);minV=Math.min(minV,s*(out-ref));maxV=Math.max(maxV,s*(out-ref));
 }
 const stable=maxI-minI<=Math.max(1e-7,Math.max(Math.abs(minI),Math.abs(maxI))*.002)&&maxV-minV<=.001;
 const coverage=samples.at(-1)[0]-samples[0][0]>=.0009;
 const avg=i=>samples.reduce((a,x)=>a+x[i],0)/samples.length;
 const controlV=s*(avg(4)-avg(5)),terminalV=s*(avg(3)-avg(5)),outputA=s*avg(6),controlA=s*avg(7);
 const checks={time:timeOK,source:sourceOK,ground:groundOK,branch:kclOK,stable,coverage};
 return {index:point.index,series:point.series,mode:point.mode,driveV:s*b.driveV,supplyV:s*b.supplyV,controlV,terminalV,outputA,controlA,sampleCount:samples.length,sourceEvidence:{minSupply,maxSupply,minDrive,maxDrive},checks,status:Object.values(checks).every(Boolean)?'PASS':'FAIL'};
}
export function curveCSV(rows){
 return 'index,series,mode,drive_normalized_V,supply_normalized_V,control_normalized_V,terminal_normalized_V,output_normalized_A,control_normalized_A,samples,status\n'+rows.map(r=>[r.index,r.series,r.mode,r.driveV,r.supplyV,r.controlV,r.terminalV,r.outputA,r.controlA,r.sampleCount,r.status].join(',')).join('\n')+'\n';
}
// A separate, already loaded same-origin engine is supplied by caller.
// No external network or source data; every point is a fresh import.
export async function acquirePoint(sim,point,{signal,timeoutMs=15000}={}){
 const b=point.bench;
 sim.setSimRunning(false);await sim.importCircuit(b.circuit,false);
 const es=sim.getElements(),type=b.family.kind==='bjt'?'TransistorElm':b.family.kind==='mos'?'MosfetElm':'JfetElm';
 need(es.filter(e=>e.getType()===type).length===(b.family.pair?2:1),'Transistor-Import abweichend');
 const resistors=es.filter(e=>e.getType()==='ResistorElm');need(resistors.length===2+b.seriesResistorCount,'Prüfwiderstände fehlen');
 const samples=[],start=sim.getTime();let last=-Infinity,done=false,error=null,minStep=Infinity,maxStep=0;
 const old=sim.ontimestep;
 try{
  sim.ontimestep=()=>{
   try{
    if(done)return;const t=sim.getTime()-start;if(t<.005)return;if(t<=last){if(t<last)throw Error('Zeit rückläufig');return;}if(Number.isFinite(last)){const step=t-last;minStep=Math.min(minStep,step);maxStep=Math.max(maxStep,step);}last=t;
    const v=n=>sim.getNodeVoltage(n);
    const row=[t,v('SUP'),v('DRIVE'),v('OUT'),v('CTRL'),v('REF'),resistors[0].getCurrent(),resistors[1].getCurrent()];
    need(row.every(finite),'Nicht endliche Engine-Messwerte');samples.push(row);
    need(samples.length<10000,'Messpunktlimit');if(t>=.006)done=true;
   }catch(e){error=e;done=true;}
  };
  sim.setSimRunning(true);
  const started=Date.now();
  while(!done){if(signal?.aborted)throw Error('Kennlinienmessung abgebrochen');if(Date.now()-started>timeoutMs)throw Error('Kennlinienmessung Zeitlimit');await new Promise(r=>setTimeout(r,20));}
  if(error)throw error;
  const result=evaluatePoint(point,samples);
  const stepOK=Number.isFinite(minStep)&&minStep>0&&Number.isFinite(b.timeStep)&&maxStep<=b.timeStep*1.001;
  return {...result,timeStepEvidence:{requested:b.timeStep,min:minStep,max:maxStep},checks:{...result.checks,step:stepOK},status:result.status==='PASS'&&stepOK?'PASS':'FAIL'};
 }finally{sim.setSimRunning(false);sim.ontimestep=old??null;}
}
