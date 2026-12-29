// SPDX-License-Identifier: GPL-2.0-or-later
// Independent references for the native linear, symmetrically loaded
// transformer and the native previous-current backward-Euler inductor.
// Not a general hysteretic core model.
const positive=x=>Number.isFinite(x)&&x>0;
export function transformerReference({L,ratio,coupling,frequency,load,tapped=false}){
 if(![L,ratio,frequency,load].every(positive)||!positive(coupling)||coupling>=1)throw Error('Invalid transformer reference');
 const l2=L*ratio*ratio/(tapped?4:1),m=coupling*Math.sqrt(L*l2);
 const leakage=tapped?l2*(1+coupling)-2*m*m/L:l2-m*m/L;
 const q=2*Math.PI*frequency*leakage/load,dc=m/L;
 return {amplitude:dc/Math.hypot(1,q),phaseRad:-Math.atan(q),real:dc/(1+q*q),imag:-dc*q/(1+q*q),leakageH:leakage};
}
// Least squares sine/cosine fit with independent offset, robust to a nonuniform
// accepted timestep and a window not starting at a zero crossing.
export function fitFundamental(rows,frequency,valueIndex){
 if(!positive(frequency)||!Number.isInteger(valueIndex)||valueIndex<1||rows.length<20)throw Error('Invalid phasor samples');
 const a=Array.from({length:3},()=>[0,0,0,0]);
 let previous=-Infinity;
 for(const row of rows){
  const t=row[0],y=row[valueIndex];
  if(!Number.isFinite(t)||!Number.isFinite(y)||t<=previous)throw Error('Invalid phasor sample');
  previous=t;const v=[Math.sin(2*Math.PI*frequency*t),Math.cos(2*Math.PI*frequency*t),1];
  for(let i=0;i<3;i++){for(let j=0;j<3;j++)a[i][j]+=v[i]*v[j];a[i][3]+=v[i]*y;}
 }
 for(let i=0;i<3;i++){
  let p=i;for(let j=i+1;j<3;j++)if(Math.abs(a[j][i])>Math.abs(a[p][i]))p=j;
  [a[i],a[p]]=[a[p],a[i]];const q=a[i][i];if(Math.abs(q)<1e-10)throw Error('Degenerate phasor fit');
  for(let j=i;j<4;j++)a[i][j]/=q;
  for(let k=0;k<3;k++)if(k!==i){const m=a[k][i];for(let j=i;j<4;j++)a[k][j]-=m*a[i][j];}
 }
 const [sin,cos,offset]=a.map(r=>r[3]);
 let residual=0;for(const row of rows)residual=Math.max(residual,Math.abs(row[valueIndex]-sin*Math.sin(2*Math.PI*frequency*row[0])-cos*Math.cos(2*Math.PI*frequency*row[0])-offset));
 return {sin,cos,offset,amplitude:Math.hypot(sin,cos),maxResidual:residual};
}
export function phasorRatio(input,output){
 const d=input.sin**2+input.cos**2;if(!positive(d))throw Error('Unexcited input');
 const real=(output.sin*input.sin+output.cos*input.cos)/d,imag=(output.cos*input.sin-output.sin*input.cos)/d;
 return {real,imag,amplitude:Math.hypot(real,imag),phaseRad:Math.atan2(imag,real)};
}
export function inductorBEStep({current,voltage,dt,L,R,Isat=0}){
 if(![current,voltage,R,Isat].every(Number.isFinite)||R<0||Isat<0||!positive(dt)||!positive(L))throw Error('Invalid inductor reference');
 const leff=Isat===0?L:L/(1+(current/Isat)**2),g=dt/leff;
 return (current+g*voltage)/(1+g*R);
}
