// SPDX-License-Identifier: GPL-2.0-or-later
// Private, copy-only target-engine validation of a discrete regulator candidate.
const need=(v,msg)=>{if(!v)throw Error(msg);};
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const types={R:'RailElm',g:'GroundElm',r:'ResistorElm',c:'CapacitorElm',z:'ZenerElm',t:'TransistorElm',p:'ProbeElm','207':'LabeledNodeElm'};
export function inspectCandidate(text,report){
 need(typeof text==='string'&&text.length<=2097152&&report?.adapter==='discrete-regulator','Nur diskreter Regler-Prüfkandidat');
 const lines=text.trim().split(/\r?\n/).map(x=>x.trim()).filter(Boolean),header=lines[0]?.split(/\s+/);
 need(header?.[0]==='$'&&lines.filter(l=>l.startsWith('$ ')).length===1,'Simulationsheader fehlt/mehrdeutig');
 const step=Number(header[2]);need(finite(step)&&step>=1e-12&&step<=.01,'Ungültiger Zeitschritt');
 const names=Object.fromEntries(['inputNode','outputNode','groundNode'].map(k=>[k,report.modelDetails?.[k]]));
 need(Object.values(names).every(n=>typeof n==='string'&&/^DISC_N\d+$/.test(n))&&new Set(Object.values(names)).size===3,'Ungültige Referenznetze');
 const records=[],labels=new Map(),coords=[];
 for(let i=1;i<lines.length;i++){
  const p=lines[i].split(/\s+/);
  if(p[0]==='34')continue;
  need(Object.hasOwn(types,p[0])&&p.length>=6&&p.slice(1,5).every(n=>Number.isSafeInteger(Number(n))&&Math.abs(Number(n))<=1000000),'Unbekannter Datensatz oder ungültige Geometrie');
  const record={line:i,code:p[0],parts:p,index:records.length,type:types[p[0]]};
  records.push(record);coords.push(...p.slice(1,5).map(Number));
  if(p[0]==='207'){
   need(p.length===7&&/^DISC_N\d+$/.test(p[6]),'Ungültiges Zielnetzlabel');
   const point=p.slice(1,3).join(',');need(!labels.has(point)||labels.get(point)===p[6],'Widersprüchliche Zielnetzlabels');labels.set(point,p[6]);record.label=p[6];
  }
 }
 need(records.length===report.targetRecordCount&&records.length<=2000,'Bericht/Datensatzanzahl abweichend');
 const one=code=>{const x=records.filter(r=>r.code===code);need(x.length===1,'Genau ein '+code+' erforderlich');return x[0];};
 const rail=one('R'),ground=one('g'),probe=one('p');
 const at=(r,end=false)=>labels.get(r.parts.slice(end?3:1,end?5:3).join(','));
 need(at(rail)===names.inputNode&&at(ground)===names.groundNode&&at(probe)===names.outputNode&&at(probe,true)===names.groundNode,'Bericht/Netzreferenzen abweichend');
 const originalV=Number(rail.parts[8]);
 need(rail.parts.length===12&&rail.parts[6]==='0'&&Number(rail.parts[9])===0&&finite(originalV)&&originalV>0&&originalV<=1000,'Nur ideale DC-Rail');
 return {lines,header,step,names,records,rail,originalV,coordMax:Math.max(...coords)};
}
export function makeRegulatorCase(text,report,{inputV,loadOhm=null,stepFactor=1}){
 const x=inspectCandidate(text,report);
 need(finite(inputV)&&inputV>0&&inputV<=1000,'Ungültige Testversorgung');
 need(loadOhm===null||finite(loadOhm)&&loadOhm>=10&&loadOhm<=1e9,'Ungültige Zusatzlast');
 need([1,.5].includes(stepFactor),'Ungültiger Zeitschrittfaktor');
 const maxStep=x.step*stepFactor;need(maxStep>=1e-12,'Zeitschritt zu klein');
 const lines=x.lines.slice(),header=x.header.slice(),rail=x.rail.parts.slice();
 header[2]=String(maxStep);lines[0]=header.join(' ');rail[8]=String(inputV);lines[x.rail.line]=rail.join(' ');
 const expected=x.records.map(({type,label})=>({type,...(label?{label}:{})}));
 let loadIndex=null;
 if(loadOhm!==null){
  const y=Math.ceil(x.coordMax/16)*16+128;need(y<=999900,'Kein Platz für Testlast');
  lines.push('r 96 '+y+' 160 '+y+' 0 '+loadOhm,'207 96 '+y+' 64 '+y+' 0 '+x.names.outputNode,'207 160 '+y+' 192 '+y+' 0 '+x.names.groundNode);
  loadIndex=expected.length;expected.push({type:'ResistorElm'},{type:'LabeledNodeElm',label:x.names.outputNode},{type:'LabeledNodeElm',label:x.names.groundNode});
 }
 return {id:'V'+inputV+'_R'+(loadOhm??'open')+'_dt'+stepFactor,inputV,loadOhm,stepFactor,maxStep,loadIndex,names:x.names,expected,circuit:lines.join('\n')+'\n'};
}
export function sweepPlan(text,report){
 const x=inspectCandidate(text,report),voltages=[...new Set([8,12,16,20,x.originalV])].sort((a,b)=>a-b);
 const cases=voltages.flatMap(inputV=>[null,1000,100].map(loadOhm=>makeRegulatorCase(text,report,{inputV,loadOhm})));
 cases.push(makeRegulatorCase(text,report,{inputV:x.originalV,loadOhm:1000,stepFactor:.5}));
 return cases;
}
// Samples: [simulation seconds, input relative ground, output relative ground,
// ground absolute, extra load current or null]. Time-weighted linear integration.
export function summarizeTrace(samples,test,{windowS=.02}={}){
 need(Array.isArray(samples)&&samples.length>=2&&samples.length<=200000&&finite(windowS)&&windowS>0,'Unvollständige Messreihe');
 const valid=s=>Array.isArray(s)&&s.length===5&&s.slice(0,4).every(finite)&&(test.loadOhm===null?s[4]===null:finite(s[4]));
 need(samples.every(valid),'Nicht endliche Messwerte');
 const t0=samples[0][0],t1=samples.at(-1)[0],duration=t1-t0,mid=(t0+t1)/2;
 need(duration>0,'Messzeit fehlt');
 let integral=0,first=0,second=0,min=Infinity,max=-Infinity,maxStep=0,inputError=0,groundError=0,loadError=0;
 for(let i=0;i<samples.length;i++){
  const [t,vin,vout,gnd,current]=samples[i];
  min=Math.min(min,vout);max=Math.max(max,vout);inputError=Math.max(inputError,Math.abs(vin-test.inputV));groundError=Math.max(groundError,Math.abs(gnd));
  if(test.loadOhm!==null)loadError=Math.max(loadError,Math.abs(current-vout/test.loadOhm));
  if(!i)continue;
  const [p,,v]=samples[i-1],dt=t-p;need(dt>0,'Nicht streng monotone Zeit');
  maxStep=Math.max(maxStep,dt);const area=(v+vout)*dt/2;integral+=area;
  if(t<=mid)first+=area;else if(p>=mid)second+=area;else{const vm=v+(vout-v)*(mid-p)/dt;first+=(v+vm)*(mid-p)/2;second+=(vm+vout)*(t-mid)/2;}
 }
 const meanV=integral/duration,peakToPeakV=max-min,driftV=Math.abs(second-first)/(duration/2);
 const checks={window:duration>=windowS*.99,step:maxStep<=test.maxStep*1.001,input:inputError<=.01,ground:groundError<=.001,load:test.loadOhm===null||loadError<=Math.max(1e-7,.001*Math.max(Math.abs(min),Math.abs(max))/test.loadOhm)};
 const measurementPass=Object.values(checks).every(Boolean);
 const target={voltage:min>=4.75&&max<=5.25,ripple:peakToPeakV<=.05,drift:driftV<=.01};
 return {sampleCount:samples.length,durationS:duration,meanV,minV:min,maxV:max,peakToPeakV,driftV,maxObservedStepS:maxStep,inputErrorV:inputError,groundErrorV:groundError,loadErrorA:loadError,checks,measurementStatus:measurementPass?'PASS':'FAIL',targetStatus:!measurementPass?'NOT_EVALUATED':Object.values(target).every(Boolean)?'PASS':'FAIL',target};
}
export function compareRefinement(coarse,fine){
 if(coarse?.measurementStatus!=='PASS'||fine?.measurementStatus!=='PASS')return {status:'NOT_EVALUATED'};
 const meanDeltaV=Math.abs(coarse.meanV-fine.meanV),rippleDeltaV=Math.abs(coarse.peakToPeakV-fine.peakToPeakV);
 return {status:meanDeltaV<=.01&&rippleDeltaV<=.02?'PASS':'FAIL',meanDeltaV,rippleDeltaV};
}
