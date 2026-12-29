// SPDX-License-Identifier: GPL-2.0-or-later
// Native empirical filament law, not a calibrated manufacturer model.
export function filamentResistance(temp,voltage,power){
 if(![temp,voltage,power].every(Number.isFinite)||temp<=187.56||voltage<=0||power<=0)throw Error('Invalid lamp parameters');
 const t=Math.min(temp,5390);
 return voltage*voltage/power*(1.26104-4.90662*Math.sqrt(17.1839/t-.00318794)-7.8569/(t-187.56));
}
export function filamentStep(temp,previousPower,dt,{power,warm,cool}){
 if(![temp,previousPower,dt,power,warm,cool].every(Number.isFinite)||temp<0||previousPower<0||dt<=0||power<=0||warm<=0||cool<=0)throw Error('Invalid thermal parameters');
 const cw=1.57e-4*power*warm/.4,cc=1.57e-4*power*cool/.4,rth=2600/power;
 const heated=temp+previousPower*dt/cw;
 return heated-dt*(heated-300)/(cc*rth);
}
