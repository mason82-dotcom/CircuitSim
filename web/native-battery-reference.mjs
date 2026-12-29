// SPDX-License-Identifier: GPL-2.0-or-later
// Independent terminal/charge reference for a first-order Thevenin battery.
export function interpolateOCV(table,soc){
 if(!Array.isArray(table)||table.length<2||!Number.isFinite(soc)||table.some((p,i)=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||(i>0&&p[0]<=table[i-1][0])))throw Error('Invalid OCV table or SOC');
 if(soc<=table[0][0])return table[0][1];
 for(let i=1;i<table.length;i++){const [x,v]=table[i];if(soc<=x){const [x0,v0]=table[i-1];return v0+(v-v0)*(soc-x0)/(x-x0);}}
 return table.at(-1)[1];
}
export function batteryStep({soc,polarization,current},{current:nextCurrent,dt,capacityAh,r1,c1}){
 if(![soc,polarization,current,nextCurrent,dt,capacityAh,r1,c1].every(Number.isFinite)||dt<=0||capacityAh<=0||r1<=0||c1<=0)throw Error('Invalid battery step');
 const a=dt/(2*r1*c1);
 return {soc:Math.min(1,soc-nextCurrent*dt/(3600*capacityAh)),polarization:((1-a)*polarization+dt*(current+nextCurrent)/(2*c1))/(1+a)};
}
