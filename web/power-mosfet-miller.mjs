// SPDX-License-Identifier: GPL-2.0-or-later
import {powerModels} from './power-mosfet.mjs';
import {spiceNumber} from './transistor-library.mjs';
import {depletionC,depletionQ,makePowerCoupledRecoveryBench,switchingReferenceDeck,periodicCoupledDemo} from './power-mosfet-dynamics.mjs';
import {createCapacitanceLaw} from './nonlinear-capacitance.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
const names=['D2','D3','RL','FI2','EV16','CAP','FI1','RCAP','D4'];
// Pin mapping follows cccs.cpp/vcvs.cpp MNA stamps at the pinned Qucs
// revision, not the drawing orientation. D2 has K,A source ordering.
export function millerSource(part){
 const source=powerModels().find(m=>m.part===part);need(source,'Unknown power MOSFET');
 const p=source.parts,get=(n,k)=>spiceNumber(p[n].properties[k].replace(/mA$/,'m'));
 need(get('FI1','G')===-1&&get('FI2','G')===-1&&get('EV16','G')===1,'Unsupported controlled-source gain');
 const diode=n=>Object.fromEntries(['Is','N','Rs','Cj0','Vj','M','Tt','Bv'].filter(k=>p[n].properties[k]!==undefined).map(k=>[k,get(n,k)]));
 const d2=diode('D2'),d3=diode('D3'),d4=diode('D4');
 need(d2.Is===1e-32&&d2.N===50&&d2.Rs===0&&d2.Tt===0&&d2.Bv===0&&d3.Cj0===0&&d4.Cj0===0&&d3.Tt===0&&d4.Tt===0&&d3.Bv===0&&d4.Bv===0,'Unsupported auxiliary diode physics');
 const c={CJO:d2.Cj0,VJ:d2.Vj,M:d2.M,FC:get('D2','Fc')},CAP=get('CAP','C'),RL=get('RL','R'),RCAP=get('RCAP','R');
 need(CAP>0&&RL>0&&RCAP>0&&c.FC>0&&c.FC<1,'Invalid auxiliary parameters');
 const voltages=[...Array.from({length:64},(_,i)=>-1+i/64),-c.FC*c.VJ,0,...Array.from({length:190},(_,i)=>10*(i+1)/190)];
 const law=createCapacitanceLaw([...new Set(voltages)].sort((a,b)=>a-b).map(v=>[v,depletionC(c,v)]));
 return {part,sourceRevision:source.sourceRevision,sourceUrl:source.sourceUrl,sourceElements:Object.fromEntries(names.map(n=>[n,p[n]])),d2,d3,d4,c,CAP,RL,RCAP,law,quality:'ISOLATED_MILLER_AUXILIARY_UNVALIDATED',omissions:['Full MOSFET channel, body diode and intrinsic overlaps','Temperature dependence','Independent vendor calibration']};
}
const attrs=o=>Object.entries(o).map(([k,v])=>k+'="'+v+'"').join(' ');
export function makeMillerBench(part,dt=1e-9){
 need([1e-9,2e-9].includes(dt),'Invalid timestep');
 const m=millerSource(part),end=6e-6,tOn=1e-6,tOff=3e-6,edge=1e-6,driveOhm=10,drain=5,gate=10;
 const lines=['<cir f="1" ts="'+dt+'" ic="10" cb="50" pb="50" vr="5">'];
 const add=(tag,x,a={})=>lines.push('<'+tag+' '+attrs({x:x.join(' '),f:0,...a})+'/>'),label=(x,y,n,dir=1)=>add('ln',[x,y,x+32*dir,y],{te:n});
 let i=0;
 const slot=()=>{const j=i++;return [96+j%3*224,160+Math.floor(j/3)*112];};
 const two=(tag,a,b,props)=>{const [x,y]=slot();add(tag,[x,y,x+64,y],props);label(x,y,a,-1);label(x+64,y,b);};
 const controlled=(tag,ip,im,op,om,ex)=>{const [x,y]=slot();add(tag,[x,y,x+48,y],{f:1,ic:2,ex});label(x,y,ip,-1);label(x,y+16,im,-1);label(x+48,y,op);label(x+48,y+16,om);};
 const modelNames=['D2','D3','D4'].map(n=>'cs_miller_'+part+'_'+n);
 for(const [j,d] of [m.d2,m.d3,m.d4].entries())lines.push('<dm '+attrs({nm:modelNames[j],f:0,is:d.Is,rs:d.Rs,n:d.N,bv:0})+'/>');
 add('R',[96,64,96,32],{wf:0,maxv:drain,bias:0});label(96,64,'ML_DI');
 add('ExtVoltage',[320,64,320,32],{wf:1,maxv:0,nm:'MILLER_GATE'});label(320,64,'ML_DRIVE');
 add('g',[544,64,544,80]);label(544,64,'ML_0');
 two('r','ML_DRIVE','ML_GI',{r:driveOhm});
 // Qucs VCVS input nodes 1/4, output 2/3: V10=VDI-VGI.
 controlled('VCVS','ML_DI','ML_GI','ML_10','ML_0','a-b');
 // Qucs CCCS sense nodes 1/4, output 2/3: I(GI->DI)=-I(sense).
 // CircuitJS current-source expression sign is inverted vs SPICE.
 controlled('CCCS','ML_4','ML_0','ML_GI','ML_DI','a');
 controlled('CCCS','ML_11','ML_6','ML_GI','ML_DI','a');
 two('d','ML_4','ML_5',{mo:modelNames[0]});
 two('d','ML_0','ML_5',{mo:modelNames[1]});
 two('d','ML_0','ML_6',{mo:modelNames[2]});
 two('r','ML_5','ML_10',{r:m.RL});
 two('r','ML_6','ML_10',{r:m.RCAP});
 // D2 split into a native conduction branch and charge-conserving C(V).
 const cap=(a,b,law)=>two('c',a,b,{f:2,c:law.capacitance(0),iv:0,vd:0,sr:0,csCv:law.points.map(p=>p.join(',')).join(';')});
 cap('ML_5','ML_4',m.law);
 cap('ML_11','ML_10',createCapacitanceLaw([[-20,m.CAP],[0,m.CAP],[20,m.CAP]]));
 lines.push('</cir>');
 return {...m,dt,end,tOn,tOff,edge,driveOhm,drain,gate,modelNames,circuit:lines.join('\n')+'\n'};
}
export function millerReferenceDeck(b,{on=b.tOn,off=b.tOff,file='trace.dat'}={}){
 need(/^[a-zA-Z0-9_./-]+$/.test(file)&&on>0&&off>on+b.edge&&off+b.edge<b.end,'Invalid reference plan');
 const card=(n,d,extra='')=>'.model '+n+' D (IS='+d.Is+' N='+d.N+' RS='+d.Rs+extra+')';
 return ['Isolated Qucs auxiliary Miller network, nominal temperature','.temp 26.85','.options method=gear maxord=1 reltol=1e-5 abstol=1e-12',
 'Vdrain di 0 '+b.drain,'Vdrive drive 0 PWL(0 0 '+on+' 0 '+(on+b.edge)+' '+b.gate+' '+off+' '+b.gate+' '+(off+b.edge)+' 0 '+b.end+' 0)',
 'Rdrive drive gi '+b.driveOhm,'EV16 n10 0 di gi 1','VFI2 n4 0 0','FFI2 gi di VFI2 -1','VFI1 n11 n6 0','FFI1 gi di VFI1 -1',
 'D2 n4 n5 AUX2','D3 0 n5 AUX3','D4 0 n6 AUX4','RL n5 n10 '+b.RL,'RCAP n6 n10 '+b.RCAP,'CAP n11 n10 '+b.CAP,
 card('AUX2',b.d2,' CJO='+b.c.CJO+' VJ='+b.c.VJ+' M='+b.c.M+' FC='+b.c.FC+' TT=0'),card('AUX3',b.d3),card('AUX4',b.d4),
 '.control','set numdgt=15','set wr_singlescale','set wr_vecnames','tran '+b.dt/4+' '+b.end+' 0 '+b.dt/4,'wrdata '+file+' v(drive) v(gi) v(di) v(n4) v(n5) v(n6) v(n10) v(n11) i(VFI2) i(VFI1)','quit','.endc','.end'].join('\n')+'\n';
}
export const millerCharge=(b,v)=>depletionQ(b.c,v);

// Reuse the exact accepted auxiliary topology, placing it on a separate
// drawing grid and joining only its three external named nodes.
export function makeCoupledMillerBench(part,profile='source'){
 const base=makePowerCoupledRecoveryBench(part,profile),aux=makeMillerBench(part);
 const lines=aux.circuit.trim().split('\n'),first=lines.findIndex(l=>l.startsWith('<VCVS '));
 need(first>0&&lines.at(-1)==='</cir>','Auxiliary layout changed');
 const definitions=lines.filter(l=>l.startsWith('<dm ')), elements=lines.slice(first,-1).map(l=>
  l.replace(/x="(-?\d+) (-?\d+) (-?\d+) (-?\d+)"/,(_,x,y,z,t)=>'x="'+(Number(x)+800)+' '+y+' '+(Number(z)+800)+' '+t+'"')
   .replace(/te="ML_(GI|DI|0)"/g,(_,n)=>'te="SW_'+(n==='0'?'S':n)+'"'));
 need(definitions.length===3&&elements.filter(l=>l.startsWith('<CCCS ')).length===2,'Auxiliary topology changed');
 const circuit=base.circuit.replace('</cir>',[...definitions,...elements,'</cir>'].join('\n'));
 const auxLaws={D2:aux.law,CAP:createCapacitanceLaw([[-20,aux.CAP],[0,aux.CAP],[20,aux.CAP]])};
 return {...base,circuit,miller:true,aux,auxLaws,laws:{...base.laws,...auxLaws},sr:[...base.sr,0,0],quality:'COUPLED_MILLER_UNVALIDATED',omissions:base.omissions.filter(x=>!x.startsWith('Qucs auxiliary'))};
}
export function coupledMillerReferenceDeck(b,options={}){
 need(b.miller,'Missing coupled Miller network');
 const lines=switchingReferenceDeck(b,options).trim().split('\n');
 const aux=millerReferenceDeck(b.aux).trim().split('\n');
 const first=aux.findIndex(l=>l.startsWith('D2 ')),stop=aux.indexOf('.control'),control=lines.indexOf('.control');
 need(first>0&&stop>first&&control>0,'Reference topology changed');
 // Controlled-source lines share a line array with drive resistor in the
 // generator but are serialized separately. Preserve all original names.
 const controlled=aux.filter(l=>/^(EV16|VFI2|FFI2|VFI1|FFI1) /.test(l));
 need(controlled.length===5,'Missing reference controlled sources');
 lines.splice(control,0,...controlled,...aux.slice(first,stop));
 const index=lines.findIndex(l=>l.startsWith('wrdata '));need(index>0,'Missing reference output');
 lines[index]+=' v(n4) v(n5) v(n6) v(n10) v(n11) i(VFI2) i(VFI1)';
 return lines.join('\n')+'\n';
}

// The controlled-source auxiliary circuit is a mathematical charge
// shaping network, not a physical thermal network. Its ideal mirror
// supplies energy independently. Keep the port work and the auxiliary
// power balance distinct from physical channel/body/series losses.
export function millerPowerTerms(z,RL,RCAP){
 const r=z.res,c=z.cap,D=z.auxDiode;
 const portW=(z.di-z.gi)*(z.i1+z.i2);
 const mirrorW=(z.n10-z.ground)*(r[7]+r[8]+c[4]);
 const senseW=(z.n4-z.ground)*z.i2+(z.n11-z.n6)*z.i1;
 const resistorW=r[7]*r[7]*RL+r[8]*r[8]*RCAP;
 const diodeW=(z.n4-z.n5)*D[0]+(z.ground-z.n5)*D[1]+(z.ground-z.n6)*D[2];
 const esrW=c[3]*c[3]*z.sr[3]+c[4]*c[4]*z.sr[4];
 const values={portW,mirrorW,senseW,resistorW,diodeW,esrW};
 need(Object.values(values).every(Number.isFinite),'Invalid Miller power evidence');
 return values;
}

export function makePowerMillerDemo(part,mode='miller-source'){
 need(['miller-source','miller-zero-tt'].includes(mode),'Unknown Miller demo');
 return {...periodicCoupledDemo(makeCoupledMillerBench(part,mode.slice(7))),scope:'Periodic nominal-temperature reduced channel and source-based Miller network; artificial auxiliary loss excluded from physical thermal estimate; no manufacturer equivalence'};
}
