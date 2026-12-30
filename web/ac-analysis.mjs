// SPDX-License-Identifier: GPL-2.0-or-later
// Synchronized two-terminal U/I evaluation. Fundamental phasors are estimated
// with time-weighted least squares. Total P/S use piecewise-linear integration.
import {summarize} from './instruments.mjs';
import {frequency} from './spectrum.mjs';
function solve(a,b){
 const m=a.map((r,i)=>[...r,b[i]]);
 for(let j=0;j<3;j++){
  let k=j;for(let i=j+1;i<3;i++)if(Math.abs(m[i][j])>Math.abs(m[k][j]))k=i;
  [m[j],m[k]]=[m[k],m[j]];
  if(Math.abs(m[j][j])<1e-12)return null;
  const d=m[j][j];for(let n=j;n<4;n++)m[j][n]/=d;
  for(let i=0;i<3;i++)if(i!==j){const f=m[i][j];for(let n=j;n<4;n++)m[i][n]-=f*m[j][n];}
 }
 return m.map(r=>r[3]);
}
export function fit(a,hz,field){
 const t0=a[0].t,duration=a.at(-1).t-t0,w=2*Math.PI*hz;
 const M=Array.from({length:3},()=>[0,0,0]),b=[0,0,0];
 const basis=t=>[1,Math.cos(w*(t-t0)),Math.sin(w*(t-t0))];
 for(let i=0;i<a.length;i++){
  const weight=((i?a[i].t-a[i-1].t:0)+(i<a.length-1?a[i+1].t-a[i].t:0))/(2*duration);
  const x=basis(a[i].t),y=a[i][field];
  for(let j=0;j<3;j++){b[j]+=weight*x[j]*y;for(let k=0;k<3;k++)M[j][k]+=weight*x[j]*x[k];}
 }
 const q=solve(M,b);if(!q)return null;
 let error=0;
 for(let i=0;i<a.length;i++){
  const weight=((i?a[i].t-a[i-1].t:0)+(i<a.length-1?a[i+1].t-a[i].t:0))/(2*duration);
  const x=basis(a[i].t),pred=q[0]+q[1]*x[1]+q[2]*x[2];error+=weight*(a[i][field]-pred)**2;
 }
 const rms=Math.hypot(q[1],q[2])/Math.SQRT2;
 return {re:q[1]/Math.SQRT2,im:-q[2]/Math.SQRT2,rms,offset:q[0],residual:rms>0?Math.sqrt(error)/rms:Infinity};
}
export function analyzeAC(samples,voltageChannel,currentChannel){
 if(!Array.isArray(samples)||samples.length<2||samples.length>200000||!Number.isInteger(voltageChannel)||!Number.isInteger(currentChannel)||voltageChannel===currentChannel||voltageChannel<0||currentChannel<0)throw Error('Ungültige U/I-Aufnahme');
 const a=samples.map(p=>({t:p.t,v:p.v?.[voltageChannel],i:p.v?.[currentChannel]}));
 const s=summarize(a),apparent=s.rmsV*s.rmsI;
 const total={rmsV:s.rmsV,rmsI:s.rmsI,meanV:s.meanV,meanI:s.meanI,activePower:s.power,apparentPower:apparent,powerFactor:apparent>1e-18?Math.max(-1,Math.min(1,s.power/apparent)):null};
 const rejected=reason=>({total,fundamental:null,reason});
 const fv=frequency(a),fi=frequency(a.map(p=>({t:p.t,v:p.i})));
 if(!fv||!fi||Math.abs(fv.hz-fi.hz)/fv.hz>.005)return rejected('Keine übereinstimmende stabile Frequenz (mindestens drei steigende Mittellinien-Durchgänge je Signal erforderlich).');
 if(s.time*fv.hz<2||s.maxStep*fv.hz>1/32)return rejected('Messfenster oder Abtastdichte unzureichend (mindestens 32 Schritte je Periode).');
 const v=fit(a,fv.hz,'v'),i=fit(a,fv.hz,'i');
 if(!v||!i||v.rms<1e-9||i.rms<1e-12)return rejected('Grundschwingung zu klein oder nicht bestimmbar.');
 if(v.residual>.05||i.residual>.05)return rejected('Kein hinreichend sinusförmiges stationäres Signal (Fit-Abweichung >5 %).');
 const d=i.re*i.re+i.im*i.im;
 const resistance=(v.re*i.re+v.im*i.im)/d,reactance=(v.im*i.re-v.re*i.im)/d;
 const p1=v.re*i.re+v.im*i.im,q1=v.im*i.re-v.re*i.im;
 return {total,reason:null,fundamental:{hz:fv.hz,phaseDeg:Math.atan2(reactance,resistance)*180/Math.PI,
  impedance:Math.hypot(resistance,reactance),resistance,reactance,rmsV:v.rms,rmsI:i.rms,
  activePower:p1,reactivePower:q1,apparentPower:v.rms*i.rms,powerFactor:Math.cos(Math.atan2(reactance,resistance)),
  voltageResidual:v.residual,currentResidual:i.residual}};
}

// Relative phase of synchronous scalar channels, independent of units.
// Positive result: channel leads reference. No inferred impedance or power.
export function relativePhases(samples,reference){
 if(!Array.isArray(samples)||samples.length<2||samples.length>200000)throw Error('Ungültige Aufnahme');
 const count=samples[0]?.v?.length;
 if(!Number.isInteger(count)||count<1||count>4||!Number.isInteger(reference)||reference<0||reference>=count)throw Error('Ungültiger Referenzkanal');
 let maxStep=0;
 for(let j=0;j<samples.length;j++){
  const p=samples[j];if(!Number.isFinite(p.t)||!Array.isArray(p.v)||p.v.length!==count||!p.v.every(Number.isFinite))throw Error('Ungültiger Abtastwert');
  if(j){const dt=p.t-samples[j-1].t;if(!(dt>0))throw Error('Zeitfolge ungültig');maxStep=Math.max(maxStep,dt);}
 }
 const ref=samples.map(p=>({t:p.t,v:p.v[reference]})),f=frequency(ref);
 if(!f||maxStep*f.hz>1/32)return {reference,hz:null,channels:[],reason:'Referenzfrequenz/Abtastung nicht ausreichend.'};
 const base=fit(ref,f.hz,'v');
 if(!base||base.rms<1e-12||base.residual>.05)return {reference,hz:null,channels:[],reason:'Referenzsignal nicht hinreichend sinusförmig.'};
 const channels=[];
 for(let i=0;i<count;i++){
  const a=samples.map(p=>({t:p.t,v:p.v[i]})),fi=frequency(a);
  if(!fi||Math.abs(fi.hz-f.hz)/f.hz>.005){channels.push({index:i,phaseDeg:null,reason:'Keine gemeinsame stabile Frequenz'});continue;}
  const q=fit(a,f.hz,'v');
  if(!q||q.rms<1e-12||q.residual>.05){channels.push({index:i,phaseDeg:null,reason:'Sinusanpassung unzureichend'});continue;}
  const re=q.re*base.re+q.im*base.im,im=q.im*base.re-q.re*base.im;
  channels.push({index:i,phaseDeg:Math.atan2(im,re)*180/Math.PI,residual:q.residual,reason:null});
 }
 return {reference,hz:f.hz,channels,reason:null};
}
