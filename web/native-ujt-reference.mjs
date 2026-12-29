// SPDX-License-Identifier: GPL-2.0-or-later
// Parameters from the pinned 2N2646-inspired native composite, not a
// manufacturer-qualified compact model.
export const UJT=Object.freeze({rb2:2518,rb1Series:38.15,g0:.00028,gain:5.75,Is:2.13e-11,n:1.8,vt:.025865});
export function ujtInterbase(ie=0){
 if(!Number.isFinite(ie)||ie<0)throw Error('Invalid emitter current');
 const rb1=UJT.rb1Series+1/(UJT.g0+UJT.gain*ie);
 return {rb1,rb2:UJT.rb2,rbb:rb1+UJT.rb2,eta:rb1/(rb1+UJT.rb2)};
}
export function ujtJunctionVoltage(ie){
 if(!Number.isFinite(ie)||ie<=-UJT.Is)throw Error('Invalid junction current');
 return UJT.n*UJT.vt*Math.log1p(ie/UJT.Is);
}
export function ujtCutoffCurrent(vbb,externalResistance=0){
 if(![vbb,externalResistance].every(Number.isFinite)||externalResistance<0)throw Error('Invalid bias');
 return vbb/(ujtInterbase().rbb+externalResistance);
}
