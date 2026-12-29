// SPDX-License-Identifier: GPL-2.0-or-later
// Quasi-static diffusion charge, not a calibrated nonequilibrium recovery model.
export const defaultJunction=Object.freeze({Is:1.7143528192808883e-7,n:2,rs:0});
export function diffusionState(v,tau,model=defaultJunction){
 if(![v,tau,model.Is,model.n,model.rs].every(Number.isFinite)||Math.abs(v)>20||tau<0||tau>1e-3||model.Is<=0||model.n<1||model.rs<0)throw Error('Invalid bounded diffusion model');
 const i=model.Is*Math.expm1(v/(model.n*.025865));
 return {i,q:tau*Math.max(i,0)};
}
export function diffusionStep({supply,resistance,dt,tau,previousQ,model=defaultJunction}){
 if(![supply,resistance,dt,previousQ].every(Number.isFinite)||Math.abs(supply)>10||resistance<1||dt<=0||previousQ<0||previousQ>1)throw Error('Invalid diffusion step');
 const r=resistance+model.rs;
 const balance=v=>{const {i,q}=diffusionState(v,tau,model);return v+r*(i+(q-previousQ)/dt)-supply;};
 let lo=-20,hi=20;
 if(balance(lo)>0||balance(hi)<0)throw Error('Diffusion load line outside bounds');
 for(let i=0;i<100;i++){const m=(lo+hi)/2;if(balance(m)<0)lo=m;else hi=m;}
 const v=(lo+hi)/2,{i,q}=diffusionState(v,tau,model),current=i+(q-previousQ)/dt;
 return {junctionV:v,terminalV:v+model.rs*current,current,charge:q,staticCurrent:i,diffusionCurrent:(q-previousQ)/dt};
}
export function makeDiffusionDiodeCandidate(tau){
 if(!Number.isFinite(tau)||tau<1e-12||tau>1e-3)throw Error('Diffusionslaufzeit: 1 ps bis 1 ms');
 return '<cir f="1" ts="0.00000005" ic="10" cb="50" pb="50" vr="5"><d x="96 96 256 96" f="2" mo="default" csTau="'+tau+'"/><ln x="96 96 64 96" f="0" te="DIODE_A"/><ln x="256 96 288 96" f="0" te="DIODE_K"/></cir>';
}
