// SPDX-License-Identifier: GPL-2.0-or-later
// Independent flux-linkage matrix; no dependency on the native matrix inverse.
export function windingMatrix(turns,L,k){
 if(!Array.isArray(turns)||turns.length<2||turns.some(n=>!Number.isFinite(n)||n===0)||!Number.isFinite(L)||L<=0||!Number.isFinite(k)||k<=0||k>=1)throw Error('Invalid transformer parameters');
 return turns.map((a,i)=>turns.map((b,j)=>L*a*b*(i===j?1:k)));
}
export function fluxLinkage(matrix,current){
 if(!Array.isArray(current)||matrix.length!==current.length||current.some(x=>!Number.isFinite(x))||matrix.some(row=>row.length!==current.length||row.some(x=>!Number.isFinite(x))))throw Error('Invalid flux inputs');
 return matrix.map(row=>row.reduce((s,x,j)=>s+x*current[j],0));
}
export function fluxResidual(matrix,previous,next,dt,backwardEuler=false){
 if(!Number.isFinite(dt)||dt<=0||previous.v.length!==matrix.length||next.v.length!==matrix.length||![...previous.v,...next.v].every(Number.isFinite))throw Error('Invalid accepted step');
 const a=fluxLinkage(matrix,previous.i),b=fluxLinkage(matrix,next.i);
 return b.map((x,j)=>x-a[j]-dt*(backwardEuler?next.v[j]:(previous.v[j]+next.v[j])/2));
}
