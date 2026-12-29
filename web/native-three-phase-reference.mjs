// SPDX-License-Identifier: GPL-2.0-or-later
// Independent flux-linkage and mechanical equations for the pinned
// five-winding induction motor. Speed is reconstructed from rotor EMF;
// no formatted RPM readout or unexposed engine property is assumed.
export function motorMatrix({Ls,Lr,Lm}){
 if(![Ls,Lr,Lm].every(Number.isFinite)||Ls<=0||Lr<=0||Lm<=0||Lm*Lm>=Ls*Lr)throw Error('Invalid motor inductances');
 const q=Math.sqrt(3)/2*Lm;
 return [[Ls,0,0,Lm,0],[0,Ls,0,-Lm/2,q],[0,0,Ls,-Lm/2,-q],[Lm,-Lm/2,-Lm/2,1.5*Lr,0],[0,q,-q,0,1.5*Lr]];
}
export function motorTorque(i,{Lm}){
 if(i.length!==5||!i.every(Number.isFinite)||!Number.isFinite(Lm))throw Error('Invalid motor currents');
 return Math.sqrt(3)*Lm*((i[1]-i[2])*i[3]-Math.sqrt(3)*i[0]*i[4]);
}
export function motorMechanicalStep(speed,i,dt,p){
 if(![speed,dt,p.J,p.b].every(Number.isFinite)||dt<=0||p.J<=0||p.b<0)throw Error('Invalid mechanical state');
 return speed+dt*(motorTorque(i,p)-p.b*speed)/p.J;
}
export function rotorEmfCoefficients(i,{Lm,Lr}){
 return [-2*(Lm*Math.sqrt(3)/2*(i[1]-i[2])+1.5*Lr*i[4]),2*(1.5*Lm*i[0]+1.5*Lr*i[3])];
}
export function inferSpeed(coeff,emf){
 const d=coeff.reduce((s,x)=>s+x*x,0);
 return d>1e-12?coeff.reduce((s,x,i)=>s+x*emf[i],0)/d:null;
}
