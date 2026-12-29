// SPDX-License-Identifier: GPL-2.0-or-later
// Small-signal capacitance conversion at ONE specified bias point.
// Not a voltage-dependent fit or a manufacturer model.
const need=(v,msg)=>{if(!v)throw Error(msg);};
const finite=v=>typeof v==='number'&&Number.isFinite(v);
export function deriveFixedCapacitances({Ciss,Coss,Crss}){
 need([Ciss,Coss,Crss].every(x=>finite(x)&&x>=0&&x<=1e-3),'Kapazitäten außerhalb Bereich');
 need(Ciss>=Crss&&Coss>=Crss,'Ciss und Coss müssen mindestens Crss entsprechen');
 return {CGS:Ciss-Crss,CGD:Crss,CDS:Coss-Crss};
}
// Backward-Euler gate charge from the real measured resistor current.
// Samples: [t, drive, gate, drain, source, gate resistor current].
export function summarizeGateCharge(samples,{polarity,driveOhm,CGS,CGD,maxStep}){
 need([1,-1].includes(polarity)&&[driveOhm,CGS,CGD,maxStep].every(finite)&&driveOhm>0&&CGS>=0&&CGD>=0&&CGS+CGD>0&&maxStep>0,'Ungültiger Ladungsprüfplan');
 need(Array.isArray(samples)&&samples.length>=10&&samples.length<=20000&&samples.every(a=>Array.isArray(a)&&a.length===6&&a.every(finite)),'Ungültige Ladungsmessung');
 let integrated=0,maxResidual=0,steps=true,branch=true;const initial=samples[0],last=samples.at(-1);
 const delta=(a,b)=>polarity*(CGS*((a[2]-a[4])-(b[2]-b[4]))+CGD*((a[2]-a[3])-(b[2]-b[3])));
 for(let i=1;i<samples.length;i++){
  const a=samples[i],b=samples[i-1],dt=a[0]-b[0];need(dt>0,'Nicht streng monotone Zeit');
  steps&&=dt<=maxStep*1.001;
  branch&&=Math.abs(a[5]-(a[1]-a[2])/driveOhm)<=1e-7;
  integrated+=polarity*a[5]*dt;maxResidual=Math.max(maxResidual,Math.abs(integrated-delta(a,initial)));
 }
 const expected=delta(last,initial),tol=Math.max(2e-10,Math.abs(expected)*.02);
 const checks={steps,branch,charge:Math.abs(integrated-expected)<=tol,trace:maxResidual<=tol,excitation:Math.abs(expected)>1e-9};
 return {status:Object.values(checks).every(Boolean)?'PASS':'FAIL',checks,integratedC:integrated,expectedC:expected,maxResidualC:maxResidual,toleranceC:tol,gateSwingV:polarity*(last[2]-initial[2]),drainSwingV:polarity*(last[3]-initial[3]),sampleCount:samples.length};
}
