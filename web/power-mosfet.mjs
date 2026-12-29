// SPDX-License-Identifier: GPL-2.0-or-later
import {POWER_SOURCE} from './power-mosfet-source.mjs';
import {spiceNumber} from './transistor-library.mjs';
import {nativeDefinition} from './transistor-models.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
const finite=Number.isFinite;
const nodes={
 M1:['MOSFET','_net7','_net9','_net8','_net8'],
 RS:['R','_net8','_net3'],D1:['Diode','_net1','_net3'],RDS:['R','_net3','_net1'],
 RD:['R','_net9','_net1'],RG:['R','_net2','_net7'],
 D2:['Diode','_net5','_net4'],D3:['Diode','_net5','gnd'],RL:['R','_net5','_net10'],
 FI2:['CCCS','_net4','_net7','_net9','gnd'],EV16:['VCVS','_net9','_net10','gnd','_net7'],
 CAP:['C','_net11','_net10'],FI1:['CCCS','_net11','_net7','_net9','_net6'],
 RCAP:['R','_net6','_net10'],D4:['Diode','_net6','gnd']
};
const mapped={M1:['Type','Vt0','Kp','W','L','Ld','Lambda','Rd','Rs','Gamma'],D1:['Is','N','Rs'],RS:['R'],RD:['R'],RG:['R'],RDS:['R']};
// This adapter is intentionally specific to the audited Qucs topology.
// Every source element and its untouched property strings are retained.
// The auxiliary nonlinear network is NOT interpreted as DC-equivalent.
export function reducePowerSource(record){
 need(record&&/^(IRFZ24N|IRFZ34N|IRFZ44N|IRFZ46N|IRF730)$/.test(record.part),'Unbekannte Leistungs-MOSFET-Quelle');
 const lines=record.netlist.trim().split(/\r?\n/).map(x=>x.trim());
 need(lines.shift()==='.Def:MOSFETs_'+record.part+' _net2 _net1 _net3'&&lines.pop()==='.Def:End','Qucs-Pinfolge geändert');
 const parts={};
 for(const l of lines){
  const m=/^(\w+):(\w+)\s+([^"]+?)\s+(\w+=".*")$/.exec(l);
  // Parse properties from the first key="value", leaving the exact node list.
  const a=/^(\w+):(\w+)\s+(.*?)\s+([A-Za-z][A-Za-z0-9]*=".*")$/.exec(l);
  need(a,'Ungültige Qucs-Netzlistenzeile');
  const [,type,name,nodeText,paramText]=a,expected=nodes[name];
  need(expected&&!Object.hasOwn(parts,name)&&expected.join(' ')===[type,...nodeText.split(/\s+/)].join(' '),'Unbekannte/geänderte Topologie: '+name);
  const props={};let rest=paramText;
  while(rest){const p=/^([A-Za-z][A-Za-z0-9]*)="([^"]*)"(?:\s+|$)/.exec(rest);need(p&&!Object.hasOwn(props,p[1]),'Ungültige Qucs-Eigenschaft: '+name);props[p[1]]=p[2];rest=rest.slice(p[0].length);}
  parts[name]={type,nodes:nodeText.split(/\s+/),properties:props};
 }
 need(Object.keys(parts).length===Object.keys(nodes).length,'Unvollständige Qucs-Topologie');
 const get=(name,key)=>{const v=parts[name].properties[key];need(v!==undefined,'Fehlender Parameter '+name+'.'+key);return spiceNumber(v.replace(/mA$/,'m'));};
 const p=parts.M1.properties,w=get('M1','W'),l=get('M1','L'),ld=get('M1','Ld');
 need(p.Type==='nfet'&&w>0&&l>2*ld&&get('M1','Gamma')===0&&get('M1','Rd')===0&&get('M1','Rs')===0,'Nicht unterstützte MOSFET-Topologie');
 const channel={VT:get('M1','Vt0'),BETA:get('M1','Kp')*w/(l-2*ld),LAMBDA:get('M1','Lambda')};
 const diode={IS:get('D1','Is'),N:get('D1','N'),RS:get('D1','Rs')};
 const resistors=Object.fromEntries(['RD','RS','RG','RDS'].map(k=>[k,get(k,'R')]));
 need(Object.values(resistors).every(x=>finite(x)&&x>0)&&diode.IS>0&&diode.N>0&&diode.RS>=0,'Ungültige statische Parameter');
 const omittedElements=Object.keys(parts).filter(k=>!Object.hasOwn(mapped,k));
 const omittedParameters=Object.fromEntries(Object.entries(mapped).filter(([k])=>k==='M1'||k==='D1').map(([k,keys])=>[k,Object.fromEntries(Object.entries(parts[k].properties).filter(([x])=>!keys.includes(x)))]));
 return {...record,parts,channel,diode,resistors,omittedElements,omittedParameters,quality:'STATIC_REDUCTION_UNVALIDATED',sourcePinOrder:['G','D','S'],sourceDiodeOrder:['K','A'],notes:['Qucs-Makromodell statisch reduziert. Separate Body-Diode mit IS/N/RS, RD/RS/RG/RDS. Intrinsische Engine-Body-Diode deaktiviert.','Nicht übernommen: D2/D3/D4, FI1/FI2, EV16, RL/RCAP und CAP; Gate-/Sperrschichtladungen, Durchbruch, Rückerholung und Temperatureffekte.','Kein Hersteller-Originalmodell und kein vollständiges Qucs-Äquivalent. Nur begrenzte DC-Vergleiche vorgesehen.']};
}
export function powerModels(){return POWER_SOURCE.map(reducePowerSource);}
export function powerCases(model){
 return [{id:'off',supply:5,gate:0,load:1000},{id:'transition',supply:5,gate:model.channel.VT+.2,load:10},{id:'on-low',supply:1,gate:10,load:1},{id:'on',supply:5,gate:10,load:1},{id:'body-diode',supply:-1.5,gate:0,load:10}];
}
const attrs=o=>Object.entries(o).map(([k,v])=>k+'="'+v+'"').join(' ');
const elm=(tag,x,a={})=>'<'+tag+' '+attrs({x:x.join(' '),f:0,...a})+'/>';
export function makePowerBench(part,state='on'){
 const m=powerModels().find(x=>x.part===part);need(m,'Unbekannter Leistungs-MOSFET');
 const c=powerCases(m).find(x=>x.id===state);need(c,'Unbekannter Prüfpunkt');
 const model=nativeDefinition('nmos',m.channel,{bodyDiode:false,bodyTerminal:false},'Qucs_'+part+'_DC');
 const dm='cs_power_diode_'+part,driveOhm=100,timeStep=1.25e-6;
 const lines=['<cir f="1" ts="'+timeStep+'" ic="10" cb="50" pb="50" vr="5">',model.definition,'<dm '+attrs({nm:dm,f:0,is:m.diode.IS,rs:m.diode.RS,n:m.diode.N,bv:0})+'/>'];
 const add=(...x)=>lines.push(elm(...x)),label=(x,y,n,dir=1)=>add('ln',[x,y,x+32*dir,y],{te:n});
 const rail=(x,y,v,n)=>{add('R',[x,y,x,y-32],{wf:0,fr:40,maxv:v,bias:0});label(x,y,n);};
 let i=0;
 const slot=()=>{const j=i++;return [96+(j%3)*224,160+Math.floor(j/3)*112];};
 const resistor=(r,a,b)=>{const [x,y]=slot();add('r',[x,y,x+64,y],{r});label(x,y,a,-1);label(x+64,y,b);};
 rail(96,64,c.supply,'PWR_SUP');rail(320,64,c.gate,'PWR_DRIVE');add('g',[544,64,544,80]);label(544,64,'PWR_S');
 resistor(c.load,'PWR_SUP','PWR_D');resistor(driveOhm,'PWR_DRIVE','PWR_G');
 resistor(m.resistors.RD,'PWR_D','PWR_DI');resistor(m.resistors.RS,'PWR_SI','PWR_S');
 resistor(m.resistors.RG,'PWR_G','PWR_GI');resistor(m.resistors.RDS,'PWR_D','PWR_S');
 const [x,y]=slot();add('f',[x,y,x+64,y],{mo:model.name});label(x,y,'PWR_GI',-1);label(x+64,y-16,'PWR_DI');label(x+64,y+16,'PWR_SI');
 const [dx,dy]=slot();add('d',[dx,dy,dx+64,dy],{mo:dm});label(dx,dy,'PWR_S',-1);label(dx+64,dy,'PWR_D');
 lines.push('</cir>');
 return {part,state,...c,driveOhm,timeStep,modelName:model.name,diodeName:dm,model:m,circuit:lines.join('\n')+'\n'};
}
export function powerReferenceDeck(b){
 const {channel:p,diode:d,resistors:r}=b.model;
 return ['Reduced Qucs static power MOSFET comparison','.temp 26.85','Vsup sup 0 '+b.supply,'Vdrive drive 0 '+b.gate,'Rload sup d '+b.load,'Rdrive drive g '+b.driveOhm,
 'RD d di '+r.RD,'RS si 0 '+r.RS,'RG g gi '+r.RG,'RDS d 0 '+r.RDS,
 'M1 di gi si si DUT W=1u L=1u','.model DUT NMOS (LEVEL=1 VTO='+p.VT+' KP='+p.BETA+' LAMBDA='+p.LAMBDA+' GAMMA=0 IS=1e-32)',
 'Dbody 0 d BODY','.model BODY D (IS='+d.IS+' N='+d.N+' RS='+d.RS+')',
 '.control','set numdgt=15','op','print v(d) v(g) v(di) v(si) v(gi)','quit','.endc','.end'].join('\n')+'\n';
}
