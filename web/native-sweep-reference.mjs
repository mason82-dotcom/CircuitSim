// SPDX-License-Identifier: GPL-2.0-or-later
// Discrete phase integral, with the sweep defined on a fixed sample grid.
export function sweepReference({min,max,amplitude,duration,dt,logarithmic,bidirectional},count){
 if(![min,max,amplitude,duration,dt].every(Number.isFinite)||min<=0||max<=min||duration<=0||dt<=0||!Number.isSafeInteger(count)||count<1||count>100000)throw Error('Invalid sweep parameters');
 const out=[],legSteps=Math.ceil(duration/dt),ratio=max/min,df=(max-min)*dt/duration;
 const frequency=n=>logarithmic?min*Math.pow(ratio,n*dt/duration):min+n*df;
 let phase=0;
 for(let j=0;j<count;j++){
  const leg=Math.floor(j/legSteps),offset=j%legSteps;
  const n=bidirectional&&leg%2?legSteps-offset:offset;
  const f=frequency(n);
  out.push({voltage:amplitude*Math.sin(phase),frequency:f,direction:bidirectional&&leg%2?-1:1,phase});
  phase+=2*Math.PI*f*dt;
 }
 return out;
}
