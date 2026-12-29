// SPDX-License-Identifier: GPL-2.0-or-later
import {powerModels} from './power-mosfet.mjs';
import {spiceNumber} from './transistor-library.mjs';
import {createCapacitanceLaw,depletionTable,makeNativeCapacitanceBench} from './nonlinear-capacitance.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
const numeric=(p,k)=>{need(Object.hasOwn(p,k),'Missing Qucs property '+k);return spiceNumber(p[k]);};
// Qucs mosfet.cpp: Cgs += Cgso * W, Cgd += Cgdo * W.
// Qucs diode.cpp: depletion pnCapacitance(Ud,Cj0,Vj,M,Fc);
// here reverse-bias magnitude only, nominal source parameters, no Tt*gd.
export function powerChargeModels(){
 return powerModels().map(m=>{
  const p=m.parts.M1.properties,d=m.parts.D1.properties,w=numeric(p,'W');
  // Source decimals have at most six significant digits; normalize only
  // binary multiplication roundoff (15 significant digits). IRF730 is
  // exactly 1 fF in the source, not a sub-minimum capacitance.
  // Never clamp values to the engine minimum.
  const overlap=k=>Number((numeric(p,k)*w).toPrecision(15));
  const Cgs=overlap('Cgso'),Cgd=overlap('Cgdo');
  const CJO=numeric(d,'Cj0'),VJ=numeric(d,'Vj'),M=numeric(d,'M');
  const constant=c=>createCapacitanceLaw([[0,c],[10,c]]);
  const laws={GS:constant(Cgs),GD:constant(Cgd),D1:createCapacitanceLaw(depletionTable({CJO,VJ,M,maxV:10,count:256}))};
  return {part:m.part,sourceUrl:m.sourceUrl,sourceRevision:m.sourceRevision,Cgs,Cgd,CJO,VJ,M,laws,quality:'ISOLATED_CHARGE_COMPONENTS_UNVALIDATED',omissions:['Intrinsic channel charge','Auxiliary nonlinear Miller network','Diode diffusion charge / recovery','Avalanche','Temperature scaling','Diode series resistance and terminal coupling in this isolated test']};
 });
}
// The native solver can return the immediately adjacent IEEE-754 value
// above exactly 10 V. Canonicalize that measured endpoint only. Keep the
// analytical law strict and reject any actual out-of-domain voltage.
export function measuredChargeVoltage(v){
 if(v===10+2**-49)return 10;
 need(Number.isFinite(v)&&v>=0&&v<=10,'Measured voltage outside 0–10 V');
 return v;
}
export function analyticCharge(m,branch,v){
 need(Number.isFinite(v)&&v>=0&&v<=10,'Reverse-bias/overlap domain 0–10 V');
 if(branch==='GS'||branch==='GD')return v*(branch==='GS'?m.Cgs:m.Cgd);
 need(branch==='D1','Unknown charge branch');
 const {CJO,VJ,M}=m;
 return M===1?CJO*VJ*Math.log1p(v/VJ):CJO*VJ*Math.expm1((1-M)*Math.log1p(v/VJ))/(1-M);
}
export function makePowerChargeFixture(part,branch,direction='charge'){
 const m=powerChargeModels().find(m=>m.part===part);need(m&&Object.hasOwn(m.laws,branch)&&['charge','discharge'].includes(direction),'Invalid charge fixture');
 const law=m.laws[branch],resistance=Math.min(1e9,Math.max(1,5e-7/law.capacitance(0))),dt=25e-9;
 const initialV=direction==='charge'?0:10,driveV=10-initialV;
 return {part,branch,direction,initialV,driveV,resistance,dt,law,model:m,circuit:makeNativeCapacitanceBench(law,{resistance,initialV,driveV,dt})};
}
