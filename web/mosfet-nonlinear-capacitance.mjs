// SPDX-License-Identifier: GPL-2.0-or-later
import {createCapacitanceLaw} from './nonlinear-capacitance.mjs';
import {makeTransistorBench} from './transistor-models.mjs';
// Synthetic positive differential capacitances, indexed by polarity-normalized
// terminal voltage. Independent two-terminal branches, NOT a multi-bias fit.
export const exampleMosCurves=Object.freeze({
 GS:[[-10,2e-9],[0,2e-9],[2,5e-9],[5,3e-9],[10,2e-9]],
 GD:[[-10,0.5e-9],[-5,1e-9],[-2,3e-9],[0,6e-9],[2,3e-9],[10,1e-9]],
 DS:[[-10,4e-9],[0,4e-9],[1,2e-9],[5,.5e-9],[10,.3e-9]]
});
export function mosCapacitanceLaws(curves,polarity){
 if(![1,-1].includes(polarity)||!curves||Object.keys(curves).sort().join(',')!=='DS,GD,GS')throw Error('Three explicit GS/GD/DS curves required');
 return Object.fromEntries(['GS','GD','DS'].map(k=>{
  const law=createCapacitanceLaw(curves[k]);
  if(law.minV> -10||law.maxV<10)throw Error('Each normalized curve must span -10 to +10 V');
  // Physical branch orientation is fixed G->S, G->D, D->S. Mirror the
  // differential capacitance for PMOS, including the asymmetric table.
  const points=law.points.map(([v,c])=>[polarity===1?v:-v,c]).sort((a,b)=>a[0]-b[0]);
  return [k,createCapacitanceLaw(points)];
 }));
}
export function makeNonlinearMosBench(id,curves=exampleMosCurves,dt=100e-9){
 if(!['nmos','pmos'].includes(id)||!Number.isFinite(dt)||dt<1e-9||dt>1e-5)throw Error('Invalid MOS capacitor fixture');
 const b=makeTransistorBench(id,{CGS:0,CGD:0,CDS:0,RD:0,RS:0},{bodyDiode:false},'off');
 const laws=mosCapacitanceLaws(curves,b.family.polarity);
 const branches=[['GS','CTRL','REF'],['GD','CTRL','OUT'],['DS','OUT','REF']];
 const extra=branches.map(([k,a,z],i)=>{
  const y=768+i*96,l=laws[k],cv=l.points.map(p=>p.join(',')).join(';');
  return '<c x="96 '+y+' 160 '+y+'" f="2" c="'+l.capacitance(0)+'" iv="0" vd="0" sr="0" csCv="'+cv+'"/>'+
   '<ln x="96 '+y+' 64 '+y+'" f="0" te="'+a+'"/><ln x="160 '+y+' 192 '+y+'" f="0" te="'+z+'"/>';
 }).join('\n');
 let circuit=b.circuit.replace('ts="0.0000025"','ts="'+dt+'"').replaceAll('cs_'+id,'cs_cv_'+id);
 const rail='<R x="320 64 320 32"';
 const at=circuit.indexOf(rail),end=circuit.indexOf('/>',at);
 if(at<0||end<at)throw Error('Drive source fixture missing');
 circuit=circuit.slice(0,at)+'<ExtVoltage x="320 64 320 32" f="0" wf="1" maxv="0" nm="GATE_STEP"/>'+circuit.slice(end+2);
 return {...b,circuit:circuit.replace('</cir>',extra+'\n</cir>'),laws,model:'cs_cv_'+id,extensionOnly:true,manufacturerVerified:false};
}
