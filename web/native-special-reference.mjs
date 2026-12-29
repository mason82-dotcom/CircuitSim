// SPDX-License-Identifier: GPL-2.0-or-later
// Independent references for the pinned generic tunnel diode and AM/FM sources.
export function tunnelCurrent(v){
 if(!Number.isFinite(v)||v<-.1||v>.7)throw Error('Voltage outside reference domain');
 return .0047*Math.exp(-.525/.026)*Math.expm1(v/.026)
    +.0047*(v/.1)*Math.exp(1-v/.1)+.000370*Math.exp(-.37)*Math.expm1(v);
}
export function tunnelLoadLine(supply){
 if(!Number.isFinite(supply)||supply<-.02||supply>.5)throw Error('Supply outside reference domain');
 // A 1-ohm series resistor makes this load line monotonic over the domain.
 let lo=-.1,hi=.7;
 for(let i=0;i<100;i++){const m=(lo+hi)/2;if(m+tunnelCurrent(m)<supply)lo=m;else hi=m;}
 const voltage=(lo+hi)/2;return {voltage,current:supply-voltage};
}
export function amVoltage(t,{carrier,signal,amplitude}){
 return amplitude*(1+Math.sin(2*Math.PI*signal*t))/2*Math.sin(2*Math.PI*carrier*t);
}
export function fmVoltage(t,{carrier,signal,amplitude,deviation}){
 return amplitude*Math.sin(2*Math.PI*carrier*t+deviation/signal*(1-Math.cos(2*Math.PI*signal*t)));
}
