// SPDX-License-Identifier: GPL-2.0-or-later
// Independent static junction/load-line reference for a bounded set of the
// pinned CircuitJS built-in diode model cards. No manufacturer equivalence.
export const nativeDiodeModels=Object.freeze({
 'default':Object.freeze({Is:1.7143528192808883e-7,Rs:0,n:2,BV:0}),
 'default-zener':Object.freeze({Is:1.7143528192808883e-7,Rs:0,n:2,BV:5.6}),
 'default-led':Object.freeze({Is:93.2e-12,Rs:.042,n:3.73,BV:0}),
 '1N4148':Object.freeze({Is:4.352e-9,Rs:.6458,n:1.906,BV:75}),
 '1N4004':Object.freeze({Is:18.8e-9,Rs:.0286,n:2,BV:400}),
 'BAT85':Object.freeze({Is:2.076e-7,Rs:2.326,n:1.023,BV:33}),
 '1N5711':Object.freeze({Is:315e-9,Rs:2.8,n:2.03,BV:70})
});
const VT=.025865;
export function diodeCurrent(v,m){
 if(!Number.isFinite(v)||Math.abs(v)>20||!m||![m.Is,m.Rs,m.n,m.BV].every(Number.isFinite)||m.Is<=0||m.Is>=.0025||m.Rs<0||m.n<1||m.BV<0)throw Error('Invalid bounded diode reference');
 const forward=Math.expm1(v/(m.n*VT));
 if(v>=0||m.BV===0)return m.Is*forward;
 const offset=m.BV-VT*Math.log(.005/m.Is-1);
 return m.Is*(forward-Math.exp((-v-offset)/VT));
}
export function diodeLoadLine(model,supply,load=1000){
 const m=nativeDiodeModels[model];
 if(!Object.hasOwn(nativeDiodeModels,model)||!Number.isFinite(supply)||Math.abs(supply)>20||!Number.isFinite(load)||load<1||load>1e9)throw Error('Invalid bounded load line');
 let lo=Math.min(0,supply),hi=Math.max(0,supply);
 for(let i=0;i<100;i++){
  const v=(lo+hi)/2,iJ=diodeCurrent(v,m);
  if(v+(load+m.Rs)*iJ<supply)lo=v;else hi=v;
 }
 const junctionV=(lo+hi)/2,currentA=(supply-junctionV)/(load+m.Rs);
 return {junctionV,currentA,terminalV:junctionV+m.Rs*currentA};
}
