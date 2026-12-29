// SPDX-License-Identifier: GPL-2.0-or-later
import {powerModels} from './power-mosfet.mjs';
import {powerChargeModels} from './power-mosfet-charge.mjs';
import {nativeDefinition} from './transistor-models.mjs';
import {spiceNumber} from './transistor-library.mjs';
import {createCapacitanceLaw} from './nonlinear-capacitance.mjs';

const need=(v,msg)=>{if(!v)throw Error(msg);};
const finite=Number.isFinite;
export const switchingSteps=Object.freeze([0.5e-9,1e-9]);
export const recoverySteps=Object.freeze([1e-9,2e-9]);
export const excitationEdgeS=50e-9;
export const rampFraction=(t,start,edge=excitationEdgeS)=>Math.min(1,Math.max(0,(t-start)/edge));
export const nominalVt=8.617333262145e-5*300;
const attrs=o=>Object.entries(o).map(([k,v])=>k+'="'+v+'"').join(' ');
const elm=(tag,x,a={})=>'<'+tag+' '+attrs({x:x.join(' '),f:0,...a})+'/>';
const sourceParam=(m,k)=>spiceNumber(m.parts.D1.properties[k]);

// Reverse voltage x = cathode minus anode. Source nominal depletion
// and standard SPICE forward continuation. No avalanche or temperature scaling.
export function depletionC(m,x){
 const {CJO,VJ,M,FC}=m;
 need(finite(x)&&x>=-1&&x<=10,'Junction voltage outside model range');
 if(x>=-FC*VJ)return CJO*Math.pow(1+x/VJ,-M);
 return CJO*Math.pow(1-FC,-1-M)*(1-FC*(1+M)-M*x/VJ);
}
export function depletionQ(m,x){
 const {CJO,VJ,M,FC}=m,k=-FC*VJ;
 need(finite(x)&&x>=-1&&x<=10,'Junction voltage outside model range');
 const integral=v=>M===1?CJO*VJ*Math.log1p(v/VJ):CJO*VJ*Math.expm1((1-M)*Math.log1p(v/VJ))/(1-M);
 if(x>=k)return integral(x);
 const dx=x-k,slope=-CJO*M/VJ*Math.pow(1-FC,-1-M);
 return integral(k)+depletionC(m,k)*dx+slope*dx*dx/2;
}
export function sourceDynamics(part){
 const model=powerModels().find(m=>m.part===part),c=powerChargeModels().find(m=>m.part===part);
 need(model&&c,'Unknown power MOSFET');
 const FC=sourceParam(model,'Fc'),TT=sourceParam(model,'Tt');
 need(FC>=0&&FC<1&&TT>=0,'Invalid source diode charge parameters');
 return {model,charge:{Cgs:c.Cgs,Cgd:c.Cgd,CJO:c.CJO,VJ:c.VJ,M:c.M,FC,TT,IS:model.diode.IS,N:model.diode.N},sourceRevision:model.sourceRevision};
}
export function diodeQ(c,x,tt=0){
 need(finite(tt)&&tt>=0,'Invalid transit time');
 return depletionQ(c,x)-tt*c.IS*Math.expm1(-x/(c.N*nominalVt));
}
function diodeC(c,x,tt){
 return depletionC(c,x)+tt*c.IS/(c.N*nominalVt)*Math.exp(-x/(c.N*nominalVt));
}
function diodeLaw(c,{minV=-1,maxV=10,tt=0}={}){
 need(minV>=-1&&minV<0&&maxV>0&&maxV<=10,'Invalid diode table domain');
 const points=new Set([minV,0,maxV]);
 // Denser forward sampling resolves the exponential diffusion term.
 for(let i=1;i<127;i++){points.add(minV*i/127);points.add(maxV*i/127);}
 const kink=-c.FC*c.VJ;
 if(kink>minV&&kink<0)points.add(kink);
 need(points.size<=256,'Diode table point limit');
 return createCapacitanceLaw([...points].sort((a,b)=>a-b).map(v=>[v,diodeC(c,v,tt)]));
}
export function switchingModel(part){
 const d=sourceDynamics(part),c=d.charge,fixed=x=>createCapacitanceLaw([[-20,x],[0,x],[20,x]]);
 return {...d,laws:{GS:fixed(c.Cgs),GD:fixed(c.Cgd),D1:diodeLaw(c)},quality:'COUPLED_REDUCED_TRANSIENT_UNVALIDATED',omissions:['Intrinsic channel charge','Qucs auxiliary nonlinear Miller network','Diode diffusion charge / recovery (separate fixture only)','Avalanche','Temperature and electrothermal coupling','Parasitic inductance','Manufacturer calibration']};
}
function drawing(dt,defs=[]){
 const lines=['<cir f="1" ts="'+dt+'" ic="10" cb="50" pb="50" vr="5">',...defs];
 const add=(...x)=>lines.push(elm(...x)),label=(x,y,n,dir=1)=>add('ln',[x,y,x+32*dir,y],{te:n});
 let i=0;
 const slot=()=>{const j=i++;return [96+j%3*224,160+Math.floor(j/3)*112];};
 const resistor=(r,a,b)=>{need(r>0,'Invalid series resistor');const [x,y]=slot();add('r',[x,y,x+64,y],{r});label(x,y,a,-1);label(x+64,y,b);};
 const cap=(law,a,b,sr=0)=>{const [x,y]=slot();add('c',[x,y,x+64,y],{f:2,c:law.capacitance(0),iv:0,vd:0,sr,csCv:law.points.map(p=>p.join(',')).join(';')});label(x,y,a,-1);label(x+64,y,b);};
 const diode=(name,a,b)=>{const [x,y]=slot();add('d',[x,y,x+64,y],{mo:name});label(x,y,a,-1);label(x+64,y,b);};
 return {add,label,slot,resistor,cap,diode,finish:()=>[...lines,'</cir>'].join('\n')+'\n'};
}
export function makePowerSwitchingBench(part,dt=0.5e-9){
 need(switchingSteps.includes(dt),'Unsupported switching timestep');
 const m=switchingModel(part),p=m.model,def=nativeDefinition('nmos',p.channel,{bodyDiode:false,bodyTerminal:false},'Qucs_'+part+'_SW');
 const diode='cs_switch_diode_'+part,supply=5,driveOhm=100,load=10,gate=10,tOn=1e-6,tOff=3e-6,end=5e-6,sr=[.1,.1,0];
 // Explicit diode series resistance: conduction AND depletion current
 // pass through the same physical resistor.
 const d=drawing(dt,[def.definition,'<dm '+attrs({nm:diode,f:0,is:p.diode.IS,rs:0,n:p.diode.N,bv:0})+'/>']);
 d.add('R',[96,64,96,32],{wf:0,fr:40,maxv:supply,bias:0});d.label(96,64,'SW_SUP');
 d.add('ExtVoltage',[320,64,320,32],{wf:1,maxv:0,nm:'POWER_GATE'});d.label(320,64,'SW_DRIVE');
 d.add('g',[544,64,544,80]);d.label(544,64,'SW_S');
 d.resistor(load,'SW_SUP','SW_D');d.resistor(driveOhm,'SW_DRIVE','SW_G');
 d.resistor(p.resistors.RD,'SW_D','SW_DI');d.resistor(p.resistors.RS,'SW_SI','SW_S');
 d.resistor(p.resistors.RG,'SW_G','SW_GI');d.resistor(p.resistors.RDS,'SW_D','SW_S');
 d.resistor(p.diode.RS,'SW_S','SW_A');
 const [x,y]=d.slot();d.add('f',[x,y,x+64,y],{mo:def.name});d.label(x,y,'SW_GI',-1);d.label(x+64,y-16,'SW_DI');d.label(x+64,y+16,'SW_SI');
 d.diode(diode,'SW_A','SW_D');
 d.cap(m.laws.GS,'SW_GI','SW_SI',sr[0]);d.cap(m.laws.GD,'SW_GI','SW_DI',sr[1]);d.cap(m.laws.D1,'SW_D','SW_A',sr[2]);
 return {...m,part,dt,supply,gate,load,driveOhm,tOn,tOff,end,edge:excitationEdgeS,sr,modelName:def.name,diodeName:diode,circuit:d.finish()};
}
// Separate coupled commutation profile; original accepted fixtures unchanged.
export function makePowerCoupledRecoveryBench(part,profile='source'){
 need(['source','zero-tt'].includes(profile),'Invalid coupled recovery profile');
 const b=makePowerSwitchingBench(part),c=b.charge,tt=profile==='source'?c.TT:0;
 const minV=-c.N*nominalVt*Math.log1p(.5/c.IS);
 need(minV>=-1&&minV<0,'Forward domain exceeds fixture limits');
 const law=diodeLaw(c,{minV,maxV:6,tt});
 const old='csCv="'+b.laws.D1.points.map(p=>p.join(',')).join(';')+'"',next='csCv="'+law.points.map(p=>p.join(',')).join(';')+'"';
 const rail='<R x="96 64 96 32" f="0" wf="0" fr="40" maxv="5" bias="0"/>';
 need(b.circuit.split(old).length===2&&b.circuit.split(rail).length===2,'Coupled fixture topology changed');
 const circuit=b.circuit.replace(old,next).replace(rail,'<ExtVoltage x="96 64 96 32" f="0" wf="1" maxv="0" nm="POWER_SUPPLY"/>');
 return {...b,circuit,profile,tt,coupled:true,forwardSupply:-1.5,tCommute:1e-6,tOn:3e-6,tOff:5e-6,end:7e-6,laws:{...b.laws,D1:law},quality:'COUPLED_DIFFUSION_UNVALIDATED',omissions:b.omissions.filter(x=>!x.startsWith('Diode diffusion')).concat('Quasistatic diffusion only; no explicit carrier storage or recovery softness')};
}
function controlLines(dt,end,file,signals){
 need(/^[a-zA-Z0-9_./-]+$/.test(file),'Invalid reference path');
 return ['.control','set numdgt=15','set wr_singlescale','set wr_vecnames','tran '+dt/4+' '+end+' 0 '+dt/4,'wrdata '+file+' '+signals,'quit','.endc','.end'];
}
function diodeCard(c,tt){return '.model BODY D (IS='+c.IS+' N='+c.N+' RS=0 CJO='+c.CJO+' VJ='+c.VJ+' M='+c.M+' FC='+c.FC+' TT='+tt+')';}
export function switchingReferenceDeck(b,{on=b.tOn,off=b.tOff,commute=b.tCommute,file='trace.dat'}={}){
 need(finite(on)&&finite(off)&&on>0&&off>on&&off<b.end,'Invalid reference timing');
 const {channel:p,diode:d,resistors:r}=b.model,c=b.charge,edge=b.edge;
 return ['Reduced power MOSFET transient reference','.temp 26.85','.options method=gear maxord=1 reltol=1e-5 abstol=1e-12',
 b.coupled?'Vsup sup 0 PWL(0 '+b.forwardSupply+' '+commute+' '+b.forwardSupply+' '+(commute+edge)+' '+b.supply+' '+b.end+' '+b.supply+')':'Vsup sup 0 '+b.supply,'Vdrive drive 0 PWL(0 0 '+on+' 0 '+(on+edge)+' '+b.gate+' '+off+' '+b.gate+' '+(off+edge)+' 0 '+b.end+' 0)',
 'Rload sup d '+b.load,'Rdrive drive g '+b.driveOhm,'RD d di '+r.RD,'RS si 0 '+r.RS,'RG g gi '+r.RG,'RDS d 0 '+r.RDS,
 'Rbody 0 a '+d.RS,'Vchannel di md 0','M1 md gi si si DUT W=1u L=1u','.model DUT NMOS (LEVEL=1 VTO='+p.VT+' KP='+p.BETA+' LAMBDA='+p.LAMBDA+' GAMMA=0 IS=1e-32)',
 'Rgs gi cgs '+b.sr[0],'Cgs cgs si '+c.Cgs,'Rgd gi cgd '+b.sr[1],'Cgd cgd di '+c.Cgd,'Dbody a d BODY',diodeCard(c,b.tt??0),
 ...controlLines(b.dt,b.end,file,'v(d) v(gi) v(di) v(si) v(g) v(drive) i(Vchannel)'+(b.coupled?' v(a) v(sup)':''))].join('\n')+'\n';
}
// A separate bounded diode commutation bench maps TT*Id to voltage-domain
// diffusion charge, not a carrier-lifetime/storage-state model. TT=0 controls
// isolate the contribution of the source transit-time term.
export function makePowerRecoveryBench(part,profile='source',dt=1e-9){
 need(['source','zero-tt'].includes(profile)&&recoverySteps.includes(dt),'Invalid recovery fixture');
 const m=sourceDynamics(part),c=m.charge,tt=profile==='source'?c.TT:0;
 const forwardDrive=-1.5,reverseDrive=5,load=10,tCommute=2e-6,end=4e-6;
 const minV=-c.N*nominalVt*Math.log1p(.5/c.IS);
 need(minV>=-1&&minV<0,'Forward domain exceeds fixture limits');
 const law=diodeLaw(c,{minV,maxV:6,tt}),name='cs_recovery_'+part;
 const d=drawing(dt,['<dm '+attrs({nm:name,f:0,is:c.IS,rs:0,n:c.N,bv:0})+'/>']);
 d.add('ExtVoltage',[96,64,96,32],{wf:1,maxv:0,nm:'REC_DRIVE'});d.label(96,64,'RR_DRIVE');
 d.add('g',[544,64,544,80]);d.label(544,64,'RR_S');
 d.resistor(load,'RR_DRIVE','RR_D');d.resistor(m.model.diode.RS,'RR_S','RR_A');d.diode(name,'RR_A','RR_D');d.cap(law,'RR_D','RR_A');
 return {...m,part,profile,tt,dt,forwardDrive,reverseDrive,load,tCommute,end,edge:excitationEdgeS,law,diodeName:name,circuit:d.finish(),quality:'QUASI_STATIC_DIFFUSION_RECOVERY_UNVALIDATED'};
}
export function recoveryReferenceDeck(b,{commute=b.tCommute,file='trace.dat'}={}){
 need(finite(commute)&&commute>0&&commute<b.end,'Invalid recovery timing');
 return ['Reduced power diode commutation reference','.temp 26.85','.options method=gear maxord=1 reltol=1e-5 abstol=1e-12',
 'Vdrive drive 0 PWL(0 '+b.forwardDrive+' '+commute+' '+b.forwardDrive+' '+(commute+b.edge)+' '+b.reverseDrive+' '+b.end+' '+b.reverseDrive+')',
 'Rload drive d '+b.load,'Rbody 0 a '+b.model.diode.RS,'Dbody a d BODY',diodeCard(b.charge,b.tt),
 ...controlLines(b.dt,b.end,file,'v(d) v(a) v(drive)')].join('\n')+'\n';
}

export function periodicCoupledDemo(b){
  need(b.coupled&&b.end>0,'Missing coupled fixture');
  const period=b.end;
  const rail=(x,low,high,delay,width)=>'<R '+attrs({x,f:4,wf:5,fr:1/period,maxv:high-low,bias:low,dutyCycle:width/period,phaseShift:2*Math.PI*(1-(delay+b.edge/2)/period),riseTime:b.edge})+'/>';
  const gate=/<ExtVoltage[^>]*nm="POWER_GATE"[^>]*\/>/,supply=/<ExtVoltage[^>]*nm="POWER_SUPPLY"[^>]*\/>/;
  need(gate.test(b.circuit)&&supply.test(b.circuit),'Missing coupled source');
  // Supply returns low during the final 50 ns before the next cycle.
  const circuit=b.circuit.replace(gate,rail('320 64 320 32',0,b.gate,b.tOn,b.tOff-b.tOn)).replace(supply,rail('96 64 96 32',b.forwardSupply,b.supply,b.tCommute,b.end-b.tCommute-b.edge));
  return {...b,circuit,demo:true,periodic:true};
}

/** Standalone editor demo: no external API signal required. Periodic excitation,
 * not the exact single-shot acceptance trace. */
export function makePowerDynamicsDemo(part,mode='switching'){
 need(['switching','source','zero-tt','coupled-source','coupled-zero-tt'].includes(mode),'Unknown dynamic demo');
 if(mode.startsWith('coupled-'))return periodicCoupledDemo(makePowerCoupledRecoveryBench(part,mode.slice(8)));
 const b=mode==='switching'?makePowerSwitchingBench(part):makePowerRecoveryBench(part,mode);
 const sw=mode==='switching',period=b.end,delay=sw?b.tOn:b.tCommute,high=sw?b.tOff-b.tOn:b.end-b.tCommute;
 const tag=sw?'POWER_GATE':'REC_DRIVE',phase=2*Math.PI*(1-(delay+b.edge/2)/period);
 const source='<R '+attrs({x:sw?'320 64 320 32':'96 64 96 32',f:4,wf:5,fr:1/period,maxv:sw?b.gate:b.reverseDrive-b.forwardDrive,bias:sw?0:b.forwardDrive,dutyCycle:high/period,phaseShift:phase,riseTime:b.edge})+'/>';
 const pattern=new RegExp('<ExtVoltage[^>]*nm="'+tag+'"[^>]*/>');
 need(pattern.test(b.circuit),'Missing external source');
 return {...b,circuit:b.circuit.replace(pattern,source),demo:true};
}
