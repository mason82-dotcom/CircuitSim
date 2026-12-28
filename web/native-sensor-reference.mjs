// SPDX-License-Identifier: GPL-2.0-or-later
// Reference calculations for pinned original CircuitJS static sensors.
// Not manufacturer models or real sensor calibration.
export function ntcResistance(temperature,r25=10000,r50=3605){
 if(![temperature,r25,r50].every(Number.isFinite)||temperature< -40||temperature>150||r25<=r50||r50<=0)throw Error('Invalid NTC reference');
 const beta=Math.log(r25/r50)/(1/298.15-1/323.15);
 return Math.round(r25*Math.exp(beta*(1/(temperature+273.15)-1/298.15)));
}
export function ldrResistance(position){
 if(!Number.isFinite(position)||position<0||position>1)throw Error('Invalid LDR position');
 // Native LDRElm.undumpXml truncates the position to a slider index.
 // setPoints then applies the native slider calibration, not identity.
 const slider=Math.trunc(position*100),effectivePosition=slider*.0099+.0001;
 const lux=10000*effectivePosition+.1;
 return {lux,resistance:Math.round((10000-lux+1)*10)};
}
