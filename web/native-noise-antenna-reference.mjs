// SPDX-License-Identifier: GPL-2.0-or-later
export function noiseStatistics(a){
 if(!Array.isArray(a)||a.length<3||!a.every(Number.isFinite))throw Error('Invalid noise samples');
 const n=a.length,mean=a.reduce((s,x)=>s+x,0)/n,variance=a.reduce((s,x)=>s+(x-mean)**2,0)/n;
 let cov=0;for(let i=1;i<n;i++)cov+=(a[i]-mean)*(a[i-1]-mean);
 return {mean,variance,min:Math.min(...a),max:Math.max(...a),lagOne:variance?cov/((n-1)*variance):0,unique:new Set(a).size};
}
export function antennaReference(dt,count){
 if(!Number.isFinite(dt)||dt<=0||!Number.isSafeInteger(count)||count<1||count>100000)throw Error('Invalid antenna sampling');
 let phase=0;const out=[];
 for(let j=0;j<count;j++){
  const t=j*dt;
  const am=[[3000,12],[2710,13],[2433,14]].reduce((s,[carrier,mod])=>s+3*Math.sin(2*Math.PI*carrier*t)*(1.3+Math.sin(2*Math.PI*mod*t)),0);
  out.push(am+3*Math.sin(phase));
  // Native stepFinished is called at the advanced time; the next voltage
  // calculation uses the resulting FM phase.
  phase+=2*Math.PI*(2200+100*Math.sin(2*Math.PI*13*(t+dt)))*dt;
 }
 return out;
}
