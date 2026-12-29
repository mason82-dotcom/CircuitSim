// SPDX-License-Identifier: GPL-2.0-or-later
// Independent model of the pinned motor-protection switch's accumulator.
export function protectionHeatStep(heat,current,dt,i2t){
 if(![heat,current,dt,i2t].every(Number.isFinite)||heat<0||dt<=0||i2t<=0)throw Error('Invalid protection step');
 return Math.max(0,heat+dt*(current**2-i2t/3));
}
export function constantTripTime(current,i2t){
 if(![current,i2t].every(Number.isFinite)||i2t<=0)throw Error('Invalid protection inputs');
 const rate=current**2-i2t/3;
 return rate>0?i2t/rate:Infinity;
}
