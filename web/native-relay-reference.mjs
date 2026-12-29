// SPDX-License-Identifier: GPL-2.0-or-later
export function coilCurrentBE(current,voltage,L,R,dt){
 if(![current,voltage,L,R,dt].every(Number.isFinite)||L<=0||R<=0||dt<=0)throw Error('Invalid RL parameters');
 return (L*current+dt*voltage)/(L+dt*R);
}
// Current filter and state machine are evaluated independently from terminal
// current samples. The native coil uses a 1 ms exponential current filter.
export function relayStep(previous,{current,time,dt,on,off,delay,type}){
 if(![current,time,dt,on,off,delay,type].every(Number.isFinite)||dt<=0||on<=off||off<0||delay<0||!Number.isInteger(type)||type<0||type>3)throw Error('Invalid relay parameters');
 const a=Math.exp(-1000*dt),avg=a*previous.avg+(1-a)*Math.abs(current);
 let {state,position,transition}=previous;
 const onDelay=type===2?0:delay,offDelay=type===1?0:delay;
 if(state===0){if(avg>on){state=1;transition=time;}}
 else if(state===1){if(avg<off)state=0;else if(time-transition>onDelay){state=2;position=type===3?1-position:1;}}
 else if(state===2){if(avg<off){state=3;transition=time;}}
 else if(state===3){if(avg>on)state=2;else if(time-transition>offDelay){state=0;if(type!==3)position=0;}}
 return {avg,state,position,transition};
}
