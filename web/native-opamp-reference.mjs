// SPDX-License-Identifier: GPL-2.0-or-later
// Independent linear-region reference for the pinned native OpAmpElm.
// The original model centers its transfer on the midpoint of output bounds.
// Does not represent saturated operation or a specific physical op amp.
export function linearDrive({gain,high,low,plus,minus}){
 if(![gain,high,low,plus,minus].every(Number.isFinite)||gain<=0||high<=low)throw Error('Invalid op-amp reference');
 const midpoint=(high+low)/2,drive=midpoint+gain*(plus-minus);
 if(drive<low||drive>high)throw Error('Outside linear op-amp region');
 return drive;
}
