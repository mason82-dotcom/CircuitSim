// SPDX-License-Identifier: GPL-2.0-or-later
import {simulateThermal} from './thermal-reference.mjs';
// Postprocess only measured dissipative energy inside the DUT boundary.
// Mean-power approximation; no electrical feedback or vendor thermal fit.
export function thermalFromMeasuredLoss(evidence,{ambient,branches,limit=150}={}){
 const keys=['resistorJ','channelJ','diodeJ','esrJ'];
 if(!evidence||!Number.isFinite(evidence.measuredDurationS)||evidence.measuredDurationS<1e-9||!keys.every(k=>Number.isFinite(evidence[k])&&evidence[k]>=0))throw Error('Invalid measured loss evidence');
 const energyJ=keys.reduce((sum,k)=>sum+evidence[k],0),duration=evidence.measuredDurationS;
 if(!Number.isFinite(evidence.dissipatedJ)||Math.abs(energyJ-evidence.dissipatedJ)>Math.max(1e-18,energyJ*1e-10))throw Error('Inconsistent measured loss sum');
 const meanPowerW=energyJ/duration,thermal=simulateThermal({ambient,branches,limit,profile:[{power:meanPowerW,duration}]});
 const exactC=ambient+branches.reduce((sum,b)=>sum+b.R*meanPowerW*(-Math.expm1(-duration/b.tau)),0);
 return {...thermal,measuredEnergyJ:energyJ,meanPowerW,duration,exactC,energyCheck:Math.abs(thermal.energyJ-energyJ)<=Math.max(1e-18,energyJ*1e-10)&&Math.abs(thermal.finalC-exactC)<=1e-10,assumedThermalParameters:true,scope:'Measured DUT loss averaged over recorded interval; user-supplied Foster impedance; no temperature feedback or manufacturer thermal rating'};
}

// Accepted-step, zero-order-held dissipation. Exact branch RC update
// for each recorded interval, even below 1 ns. Independent direct
// convolution at selected checkpoints verifies the recurrence.
// This is still one-way thermal postprocessing, not electrical feedback.
export function thermalFromLossTrace(intervals,evidence,{ambient,branches,limit=150}={}){
 const ok=(x,lo,hi)=>Number.isFinite(x)&&x>=lo&&x<=hi;
 if(!ok(ambient,-80,250)||!ok(limit,-80,500)||!Array.isArray(branches)||branches.length<1||branches.length>8||!branches.every(b=>ok(b.R,1e-4,1e4)&&ok(b.tau,1e-6,1e6))||!Array.isArray(intervals)||intervals.length<1||intervals.length>20000)throw Error('Invalid thermal trace parameters');
 let t=0,energy=0,peak=ambient,maxResidualJ=0;
 const rise=branches.map(()=>0),rows=[{time:0,power:0,junction:ambient,energy:0}],points=[];
 for(const p of intervals){
  if(!ok(p.duration,1e-12,1e6)||!ok(p.power,0,1e4)||t+p.duration>1e8)throw Error('Invalid measured loss interval');
  const end=t+p.duration;
  for(let i=0;i<branches.length;i++){
   const b=branches[i],old=rise[i],target=b.R*p.power,d=-Math.expm1(-p.duration/b.tau);
   rise[i]=old+(target-old)*d;
   const storage=b.tau/b.R*(rise[i]-old),dissipation=(target*p.duration+(old-target)*b.tau*d)/b.R;
   maxResidualJ=Math.max(maxResidualJ,Math.abs(p.power*p.duration-storage-dissipation));
  }
  points.push({start:t,end,power:p.power,duration:p.duration});
  t=end;energy+=p.power*p.duration;
  const junction=ambient+rise.reduce((s,x)=>s+x,0);
  peak=Math.max(peak,junction);rows.push({time:t,power:p.power,junction,energy});
 }
 const mean=thermalFromMeasuredLoss(evidence,{ambient,branches,limit});
 const indices=[...new Set([1,Math.floor(points.length/4),Math.floor(points.length/2),Math.floor(points.length*3/4),points.length])].filter(i=>i>0);
 let maxConvolutionErrorC=0;
 for(const n of indices){
  const at=rows[n].time;
  // Direct superposition of individual rectangular pulse responses.
  let exact=ambient;
  for(const b of branches)for(let k=0;k<n;k++){
   const p=points[k];
   exact+=b.R*p.power*Math.exp(-(at-p.end)/b.tau)*(-Math.expm1(-p.duration/b.tau));
  }
  maxConvolutionErrorC=Math.max(maxConvolutionErrorC,Math.abs(exact-rows[n].junction));
 }
 const energyErrorJ=Math.abs(energy-mean.measuredEnergyJ),durationErrorS=Math.abs(t-mean.duration);
 const energyCheck=mean.energyCheck&&energyErrorJ<=Math.max(1e-18,energy*1e-10)&&durationErrorS<=Math.max(1e-15,t*1e-10)&&maxResidualJ<=Math.max(1e-18,energy*1e-10)&&maxConvolutionErrorC<=1e-8;
 return {rows,energyJ:energy,finalC:rows.at(-1).junction,peakSampledC:peak,meanPowerW:mean.meanPowerW,meanPowerFinalC:mean.finalC,energyErrorJ,durationErrorS,maxResidualJ,maxConvolutionErrorC,checkpoints:indices.length,energyCheck,exceedsAtSample:peak>=limit,assumedThermalParameters:true,scope:'Accepted-step dissipative power trace; piecewise constant power; user-supplied Foster impedance; sampled extrema; no electrothermal feedback'};
}
