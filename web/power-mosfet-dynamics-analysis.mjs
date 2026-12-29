// SPDX-License-Identifier: GPL-2.0-or-later
// Independent trace analysis for the reduced transient and commutation benches.
// Window energies are explicitly not manufacturer-rated Eon/Eoff.
const need=(v,msg)=>{if(!v)throw Error(msg);};
export function checkTrace(rows,keys){
 need(Array.isArray(rows)&&rows.length>=10&&rows.every((r,i)=>['t',...keys].every(k=>Number.isFinite(r[k]))&&(!i||r.t>rows[i-1].t)),'Invalid or nonmonotone trace');
}
export function traceAt(rows,t,keys){
 need(t>=rows[0].t-1e-15&&t<=rows.at(-1).t+1e-15,'Trace coverage');
 if(t<=rows[0].t)return Object.fromEntries(keys.map(k=>[k,rows[0][k]]));
 if(t>=rows.at(-1).t)return Object.fromEntries(keys.map(k=>[k,rows.at(-1)[k]]));
 let lo=0,hi=rows.length-1;while(hi-lo>1){const mid=(lo+hi)>>1;if(rows[mid].t<=t)lo=mid;else hi=mid;}
 const a=rows[lo],b=rows[hi],f=(t-a.t)/(b.t-a.t);
 return Object.fromEntries(keys.map(k=>[k,a[k]+f*(b[k]-a[k])]));
}
export function integrateTrace(rows,a,b,keys,fn){
 need(b>a,'Invalid integration window');
 const times=[a,...rows.filter(r=>r.t>a&&r.t<b).map(r=>r.t),b];let sum=0;
 for(let i=1;i<times.length;i++)sum+=(times[i]-times[i-1])*(fn(traceAt(rows,times[i-1],keys))+fn(traceAt(rows,times[i],keys)))/2;
 return sum;
}
const swKeys=['d','gi','di','si','g','drive','channel'];
function crossing(rows,key,value,a,b,rising){
 const list=[{t:a,...traceAt(rows,a,[key])},...rows.filter(r=>r.t>a&&r.t<b),{t:b,...traceAt(rows,b,[key])}];
 for(let i=1;i<list.length;i++){
  const p=list[i-1],r=list[i],dy=r[key]-p[key];
  if(rising?p[key]<value&&r[key]>=value:p[key]>value&&r[key]<=value)return p.t+(r.t-p.t)*(value-p[key])/dy;
 }
 return null;
}
export function switchingMetrics(rows,b,on,off){
 checkTrace(rows,swKeys);
 const w=.8e-6,high=traceAt(rows,on-.1e-6,['d']).d,low=traceAt(rows,off-.1e-6,['d']).d;
 const top=low+.9*(high-low),bottom=low+.1*(high-low);
 const fallStart=crossing(rows,'d',top,on,on+w,false),fallEnd=crossing(rows,'d',bottom,on,on+w,false),riseStart=crossing(rows,'d',bottom,off,off+w,true),riseEnd=crossing(rows,'d',top,off,off+w,true);
 const power=r=>(r.di-r.si)*r.channel,gateI=r=>(r.drive-r.g)/b.driveOhm;
 const integrate=(a,z,fn)=>integrateTrace(rows,a,z,swKeys,fn);
 return {highV:high,lowV:low,finalV:traceAt(rows,b.end-.1e-6,['d']).d,
  fallS:fallStart!==null&&fallEnd!==null?fallEnd-fallStart:null,riseS:riseStart!==null&&riseEnd!==null?riseEnd-riseStart:null,
  gateDuringDrainFallV:fallStart!==null&&fallEnd!==null?traceAt(rows,(fallStart+fallEnd)/2,['gi']).gi:null,
  gateChargeOnC:integrate(on,on+w,gateI),gateChargeOffC:integrate(off,off+w,gateI),
  channelOnWindowJ:integrate(on,on+w,power),channelOffWindowJ:integrate(off,off+w,power),
  steadyChannelW:power(traceAt(rows,off-.1e-6,swKeys)),
  channelCycleJ:integrate(on,b.end-.1e-6,power),
  windowS:w};
}
export function recoveryMetrics(rows,b,commute){
 const keys=['d','a','drive'];checkTrace(rows,keys);
 const current=r=>(r.drive-r.d)/b.load,stop=b.end-.1e-6,window=rows.filter(r=>r.t>=commute&&r.t<=stop);
 const forwardA=-current(traceAt(rows,commute-.1e-6,keys)),peakA=Math.max(0,...window.map(current));
 const terminalReverseC=integrateTrace(rows,commute,stop,keys,r=>Math.max(0,current(r)));
 const reverseEnergyJ=integrateTrace(rows,commute,stop,keys,r=>Math.max(0,current(r))*Math.max(0,r.d));
 return {forwardA,peakA,terminalReverseC,reverseEnergyJ,finalReverseA:current(traceAt(rows,stop,keys)),windowS:stop-commute};
}
export function waveformRms(actual,reference,keys,a,b,step){
 const n=Math.floor((b-a)/step)+1;need(n>=10&&n<=10000,'Invalid RMS grid');
 const sums=Object.fromEntries(keys.map(k=>[k,0]));
 for(let i=0;i<n;i++){const t=a+i*step,x=traceAt(actual,t,keys),y=traceAt(reference,t,keys);for(const k of keys)sums[k]+=(x[k]-y[k])**2;}
 return Object.fromEntries(keys.map(k=>[k,Math.sqrt(sums[k]/n)]));
}
