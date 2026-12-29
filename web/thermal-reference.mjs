// SPDX-License-Identifier: GPL-2.0-or-later
// Independent Foster thermal impedance reference. Constant ambient, prescribed
// nonnegative dissipated power. No feedback into electrical solver.
const inRange=(x,a,b)=>typeof x==='number'&&Number.isFinite(x)&&x>=a&&x<=b;
export function simulateThermal({ambient,branches,profile,initialRise=null,limit=150}){
 if(!inRange(ambient,-80,250)||!inRange(limit,-80,500)||!Array.isArray(branches)||branches.length<1||branches.length>8||
 !Array.isArray(profile)||profile.length<1||profile.length>20000)throw Error('Invalid thermal parameters');
 for(const b of branches)if(!inRange(b.R,1e-4,1e4)||!inRange(b.tau,1e-6,1e6))throw Error('Invalid Foster branch');
 let rise=initialRise===null?branches.map(()=>0):Array.isArray(initialRise)?[...initialRise]:[];
 if(rise.length!==branches.length||!rise.every(x=>inRange(x,0,1e6)))throw Error('Invalid initial branch rise');
 const temp=()=>ambient+rise.reduce((a,b)=>a+b,0);
 let time=0,energy=0,peak=temp(),maxResidualJ=0;
 const rows=[{time,power:0,junction:temp(),rise:[...rise],energy}];
 for(const p of profile){
  if(!inRange(p.power,0,1e4)||!inRange(p.duration,1e-9,1e6)||time+p.duration>1e8)throw Error('Invalid power profile');
  rise=branches.map((b,i)=>{
   const old=rise[i],target=b.R*p.power,d=-Math.expm1(-p.duration/b.tau);
   const next=old+(target-old)*d;
   // For each mathematical Foster branch C=tau/R:
   // integral of dissipation plus change of thermal storage equals P*dt.
   const storage=b.tau/b.R*(next-old);
   const integral=(target*p.duration+(old-target)*b.tau*d)/b.R;
   maxResidualJ=Math.max(maxResidualJ,Math.abs(p.power*p.duration-storage-integral));
   return next;
  });
  time+=p.duration;energy+=p.power*p.duration;peak=Math.max(peak,temp());
  rows.push({time,power:p.power,junction:temp(),rise:[...rise],energy});
 }
 return {rows,peakSampledC:peak,finalC:temp(),energyJ:energy,maxResidualJ,limit,exceedsAtSample:peak>=limit,scope:'prescribed-power Foster reference; sampled extrema; no electrothermal feedback'};
}
// Idealized linear regulator load line. No quiescent current, loop dynamics,
// foldback, reverse current, protection hysteresis or manufacturer parameters.
export function regulatorPoint({vin,target,dropout,currentLimit,load}){
 if(!inRange(vin,0,100)||!inRange(target,0,100)||!inRange(dropout,0,100)||!inRange(currentLimit,0,100)||!inRange(load,1e-3,1e9))throw Error('Invalid regulator reference parameters');
 const voltageLimit=Math.max(0,Math.min(target,vin-dropout));
 const voltage=Math.min(voltageLimit,currentLimit*load),current=voltage/load;
 const mode=voltageLimit===0?'off':currentLimit*load<voltageLimit?'current-limit':vin-dropout<target?'dropout':'regulation';
 const inputPower=vin*current,outputPower=voltage*current;
 return {voltage,current,mode,inputPower,outputPower,loss:inputPower-outputPower};
}
export function thermalCSV(result){
 return ['time_s,power_W,junction_C,input_energy_J',...result.rows.map(r=>[r.time,r.power,r.junction,r.energy].join(','))].join('\n')+'\n';
}
