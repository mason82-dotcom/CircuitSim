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
