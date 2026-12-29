// SPDX-License-Identifier: GPL-2.0-or-later
// Independent lossless transmission-line reference, matched source, resistive load.
export function matchedSourceStep({voltage,Z0,load,delay}){
 if(![voltage,Z0,load,delay].every(Number.isFinite)||Z0<=0||load<=0||delay<=0)throw Error('Invalid transmission-line parameters');
 const incident=voltage/2,reflection=(load-Z0)/(load+Z0),reflected=incident*reflection;
 return {incident,reflection,reflected,loadVoltage:incident+reflected,inputVoltage:incident+reflected,arrival:delay,returnTime:2*delay,loadCurrent:(incident+reflected)/load};
}
