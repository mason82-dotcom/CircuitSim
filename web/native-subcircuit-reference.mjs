// SPDX-License-Identifier: GPL-2.0-or-later
export function loadedDivider(voltage,series,shunt,load){
 if(![voltage,series,shunt,load].every(Number.isFinite)||series<=0||shunt<=0||load<=0)throw Error('Invalid divider parameters');
 const parallel=1/(1/shunt+1/load),inputCurrent=voltage/(series+parallel),output=inputCurrent*parallel;
 return {output,inputCurrent,loadCurrent:output/load,shuntCurrent:output/shunt,parallel};
}
