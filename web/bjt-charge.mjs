// SPDX-License-Identifier: GPL-2.0-or-later
import {createCapacitanceLaw} from './nonlinear-capacitance.mjs';
import {nativeDefinition} from './transistor-models.mjs';
// Generic bounded two-junction charge law, independent of the native
// previous-step trapezoidal capacitance approximation. No charge partition.
export const exampleBjtCharge=Object.freeze({CJE:2e-9,VJE:.75,MJE:.33,CJC:.8e-9,VJC:.65,MJC:.5,TF:1e-7,TR:2e-7,IS:1e-13,NF:1,NR:1});
const valid=(x,lo,hi)=>typeof x==='number'&&Number.isFinite(x)&&x>=lo&&x<=hi;
export function junctionCharge({C0,VJ,M,tau,Is,n},v){
 if(!valid(v,-10,.85)||!valid(C0,1e-15,1e-5)||!valid(VJ,.1,10)||!valid(M,0,.99)||!valid(tau,0,1e-5)||!valid(Is,1e-20,1e-10)||!valid(n,.8,2))throw Error('Invalid bounded BJT junction parameters');
 const fc=.5,edge=fc*VJ,vt=n*.025865;
 const dep=x=>C0*VJ*(-Math.expm1((1-M)*Math.log1p(-x/VJ)))/(1-M);
 const cEdge=C0/(1-fc)**M,slope=C0*M/(VJ*(1-fc)**(1+M));
 const d=v-edge;
 const depletionQ=v<=edge?dep(v):dep(edge)+cEdge*d+slope*d*d/2;
 const depletionC=v<=edge?C0/(1-v/VJ)**M:cEdge+slope*d;
 const diffusionQ=tau*Is*Math.expm1(Math.max(0,v)/vt);
 const diffusionC=v>0?tau*Is*Math.exp(v/vt)/vt:0;
 const C=depletionC+diffusionC;
 if(!valid(C,1e-15,1e-3))throw Error('BJT differential capacitance exceeds supported bounds');
 return {charge:depletionQ+diffusionQ,capacitance:C,depletionQ,diffusionQ};
}
export function bjtChargeLaws(parameters=exampleBjtCharge,polarity=1){
 if(![1,-1].includes(polarity)||!parameters||Object.keys(parameters).sort().join(',')!==Object.keys(exampleBjtCharge).sort().join(','))throw Error('Explicit BJT charge parameters required');
 const p=parameters;
 const configs={BE:{C0:p.CJE,VJ:p.VJE,M:p.MJE,tau:p.TF,Is:p.IS,n:p.NF},BC:{C0:p.CJC,VJ:p.VJC,M:p.MJC,tau:p.TR,Is:p.IS,n:p.NR}};
 const v=[...Array.from({length:40},(_,i)=>-10+i*.25),...Array.from({length:171},(_,i)=>i/200)];
 return Object.fromEntries(Object.entries(configs).map(([k,c])=>{
  const points=[...new Set([...v,...(c.VJ*.5<=.85?[c.VJ*.5]:[])])].sort((a,b)=>a-b).map(x=>[polarity===1?x:-x,junctionCharge(c,x).capacitance]).sort((a,b)=>a[0]-b[0]);
  return [k,createCapacitanceLaw(points)];
 }));
}
export function makeBjtChargeBench(id,parameters=exampleBjtCharge,{reverse=false,dt=100e-9}={}){
 if(!['npn','pnp'].includes(id)||typeof reverse!=='boolean'||!valid(dt,1e-9,1e-5))throw Error('Invalid BJT charge fixture');
 const p=parameters,polarity=id==='npn'?1:-1,laws=bjtChargeLaws(p,polarity);
 const m=nativeDefinition(id,{IS:p.IS,NF:p.NF,NR:p.NR,CJE:0,CJC:0,TF:0,TR:0});
 const model='cs_q_'+id,collector=reverse?'COM':'OUT',emitter=reverse?'OUT':'COM';
 const lines=['<cir f="1" ts="'+dt+'" ic="10" cb="50" pb="50" vr="5">',m.definition.replaceAll(m.name,model)];
 const add=(tag,xy,a='')=>lines.push('<'+tag+' x="'+xy+'" f="0" '+a+'/>');
 const label=(x,y,n)=>add('ln',[x,y,x+32,y].join(' '),'te="'+n+'"');
 add('R','512 64 512 32','wf="0" maxv="'+3*polarity+'"');label(512,64,'SUP');
 add('ExtVoltage','656 64 656 32','wf="1" maxv="0" nm="BASE_STEP"');label(656,64,'DRIVE');
 const resistor=(x,a,b,r)=>{add('r',x+' 384 '+(x+64)+' 384','r="'+r+'"');label(x,384,a);label(x+64,384,b);};
 resistor(512,'SUP','OUT',2000);resistor(656,'DRIVE','BASE',1000);resistor(800,'COM','REF',1);
 add('t','96 272 160 272','pn="'+polarity+'" be="100" mo="'+model+'"');
 label(96,272,'BASE');label(160,272-16*polarity,collector);label(160,272+16*polarity,emitter);
 for(const [i,k] of ['BE','BC'].entries()){
  const y=768+i*96,l=laws[k],cv=l.points.map(x=>x.join(',')).join(';');
  lines.push('<c x="96 '+y+' 160 '+y+'" f="2" c="'+l.capacitance(0)+'" iv="0" vd="0" sr="0" csCv="'+cv+'"/>');
  label(96,y,'BASE');label(160,y,k==='BE'?emitter:collector);
 }
 add('g','960 640 960 656');label(960,640,'REF');lines.push('</cir>');
 return {id,polarity,reverse,dt,laws,model,parameters:p,circuit:lines.join('\n'),manufacturerVerified:false};
}
// Native low-injection DC current law for this explicit synthetic card:
// BF=100 BR=1, no Early effect, roll-off or leakage additions.
export function bjtStaticCurrents(vBE,vBC,polarity,{IS,NF,NR}){
 if(![1,-1].includes(polarity)||![vBE,vBC,IS,NF,NR].every(Number.isFinite))throw Error('Invalid BJT DC reference');
 const j=(v,n)=>{const x=polarity*v,vt=n*.025865;return (x> -5*vt?IS*Math.expm1(x/vt):-IS)+1e-12*x;};
 const f=j(vBE,NF),r=j(vBC,NR),ib=polarity*(f/100+r),ic=polarity*(f-2*r);
 return {ib,ic,ie:-ib-ic};
}
