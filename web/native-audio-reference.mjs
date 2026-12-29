// SPDX-License-Identifier: GPL-2.0-or-later
export function interpolatedAudio(data,rate,time,voltage){
 if(![rate,time,voltage].every(Number.isFinite)||rate<=0||time<0)throw Error('Invalid audio parameters');
 const pos=time*rate,i=Math.floor(pos),fraction=pos-i;
 if(i>=data.length)return 0;
 return voltage*(data[i]*(1-fraction)+(data[i+1]??0)*fraction);
}
export function audioMeans(rows,firstBoundary,sampleStep){
 if(!Number.isFinite(firstBoundary)||!Number.isFinite(sampleStep)||sampleStep<=0)throw Error('Invalid sample grid');
 let next=firstBoundary,sum=0,count=0;const out=[];
 for(const z of rows){
  sum+=z.voltage;count++;
  if(z.time>=next){out.push(sum/count);sum=0;count=0;next+=sampleStep;}
 }
 return out;
}
export function normalizedPCM(samples,rate){
 if(!samples.length||!samples.every(Number.isFinite)||!Number.isFinite(rate)||rate<=0)throw Error('Invalid PCM input');
 const min=Math.min(...samples),max=Math.max(...samples),center=(min+max)/2;
 if(max===min)throw Error('Constant signal has no normalization range');
 const mult=.25*32766/(max-center),fadeLength=Math.floor(rate/20);
 // PCM has a single integer zero, unlike JavaScript's signed zero.
 return samples.map((x,i)=>Math.floor((x-center)*(i<fadeLength?i*mult/fadeLength:i>samples.length-fadeLength?(samples.length-i)*mult/fadeLength:mult)) || 0);
}
