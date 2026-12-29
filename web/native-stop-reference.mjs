// SPDX-License-Identifier: GPL-2.0-or-later
// Discrete specification on accepted voltage samples (integer ticks).
export function expectedStop(samples,{threshold,type,duration,count,delay}){
 let armed=false,run=0,events=0,trigger=null;
 for(let k=0;k<samples.length;k++){
  const active=type===0?samples[k]>=threshold:samples[k]<=threshold;
  if(!active){armed=true;run=0;}
  else if(armed){
   run++;
   if(run===duration+1&&++events===count)trigger=k+1;
  }
  if(trigger!==null&&k+1>=trigger+delay)return {tick:k+1,trigger,events};
 }
 return null;
}
