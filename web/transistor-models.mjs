// SPDX-License-Identifier: GPL-2.0-or-later
// Native pinned CircuitJS XML model definitions. Generic engineering presets,
// not measured or manufacturer-qualified part numbers.
const range=(initial,min,max,unit)=>Object.freeze({initial,min,max,unit});
const bjt=Object.freeze({
 RB:range(0,0,1e6,'Ω'),RC:range(0,0,1e6,'Ω'),RE:range(0,0,1e6,'Ω'),
 BF:range(100,1,10000,''),IS:range(1e-13,1e-20,1e-4,'A'),
 BR:range(1,.01,10000,''),NF:range(1,.5,10,''),NR:range(1,.5,10,''),
 ISE:range(0,0,1e-3,'A'),NE:range(1.5,.5,10,''),ISC:range(0,0,1e-3,'A'),NC:range(2,.5,10,''),
 IKF:range(0,0,1e4,'A; 0=aus'),IKR:range(0,0,1e4,'A; 0=aus'),
 VAF:range(0,0,1e6,'V; 0=aus'),VAR:range(0,0,1e6,'V; 0=aus'),
 CJE:range(0,0,1e-3,'F'),VJE:range(.75,.1,10,'V'),MJE:range(.33,0,.99,''),
 CJC:range(0,0,1e-3,'F'),VJC:range(.75,.1,10,'V'),MJC:range(.33,0,.99,''),
 TF:range(0,0,.01,'s'),TR:range(0,0,.01,'s')});
const fet=(threshold,beta)=>Object.freeze({RD:range(0,0,1e6,'Ω'),RS:range(0,0,1e6,'Ω'),VT:range(threshold,-20,20,'V, polaritätsnormiert'),BETA:range(beta,1e-8,100,'A/V²'),LAMBDA:range(0,0,10,'1/V'),CGS:range(0,0,1e-3,'F'),CGD:range(0,0,1e-3,'F'),CDS:range(0,0,1e-3,'F')});
export const families=Object.freeze([
 {id:'npn',label:'NPN · BJT',kind:'bjt',polarity:1},
 {id:'pnp',label:'PNP · BJT',kind:'bjt',polarity:-1},
 {id:'ndarl',label:'NPN · Darlington (2 BJT)',kind:'bjt',polarity:1,pair:true},
 {id:'pdarl',label:'PNP · Darlington (2 BJT)',kind:'bjt',polarity:-1,pair:true},
 {id:'nmos',label:'NMOS · Anreicherung',kind:'mos',polarity:1},
 {id:'pmos',label:'PMOS · Anreicherung',kind:'mos',polarity:-1},
 {id:'nmosd',label:'NMOS · Verarmung',kind:'mos',polarity:1,depletion:true},
 {id:'pmosd',label:'PMOS · Verarmung',kind:'mos',polarity:-1,depletion:true},
 {id:'njfet',label:'N-JFET',kind:'jfet',polarity:1},
 {id:'pjfet',label:'P-JFET',kind:'jfet',polarity:-1}
].map(Object.freeze));
const need=(v,msg)=>{if(!v)throw Error(msg);};
const family=id=>{const f=families.find(x=>x.id===id);need(f,'Unbekannte Transistorfamilie');return f;};
export function modelSchema(id){const f=family(id);return f.kind==='bjt'?bjt:fet(f.kind==='jfet'?-4:f.depletion?-2:1.5,f.kind==='jfet'?.00125:.02);}
export function defaults(id){return Object.fromEntries(Object.entries(modelSchema(id)).map(([k,v])=>[k,v.initial]));}
export function normalizeModel(id,parameters={},options={}){
 const f=family(id),schema=modelSchema(id);
 need(parameters&&typeof parameters==='object'&&!Array.isArray(parameters),'Ungültige Parameter');
 need(options&&typeof options==='object'&&!Array.isArray(options),'Ungültige Modelloptionen');
 need(Object.keys(parameters).every(k=>Object.hasOwn(schema,k)),'Unbekannter Modellparameter');
 need(Object.keys(options).every(k=>['bodyDiode','bodyTerminal'].includes(k)&&typeof options[k]==='boolean'),'Unbekannte Modelloption');
 const p={...defaults(id),...parameters};
 for(const [k,{min,max}] of Object.entries(schema))need(typeof p[k]==='number'&&Number.isFinite(p[k])&&p[k]>=min&&p[k]<=max,'Ungültiger Parameter '+k);
 // A reciprocal is serialized for these native BJT parameters.
 if(f.kind==='bjt')for(const k of ['IKF','IKR','VAF','VAR'])need(p[k]===0||p[k]>=1e-12,'Parameter zu klein: '+k);
 if(f.kind!=='bjt')need(f.kind==='jfet'||f.depletion?p.VT<0:p.VT>0,'VT-Vorzeichen passt nicht zur Modellfamilie');
 const bodyDiode=options.bodyDiode??(f.kind==='mos'),bodyTerminal=options.bodyTerminal??false;
 need(f.kind==='mos'||!bodyDiode&&!bodyTerminal,'Body nur bei MOSFET');
 need(!bodyTerminal||bodyDiode,'Body-Anschluss erfordert Body-Diode');
 return {family:f,parameters:p,bodyDiode,bodyTerminal};
}
const attrs=o=>Object.entries(o).map(([k,v])=>k+'="'+v+'"').join(' ');
const elm=(tag,x,a={})=>'<'+tag+' '+attrs({x:x.join(' '),f:0,...a})+'/>';
const inv=v=>v===0?0:1/v;
export function nativeDefinition(id,parameters={},options={},displayName=null){
 const m=normalizeModel(id,parameters,options),p=m.parameters,f=m.family;
 need(displayName===null||typeof displayName==='string'&&/^[a-zA-Z0-9_.-]{1,48}$/.test(displayName),'Ungültiger Modellname');
 const name=displayName===null?'cs_'+id:'cs_candidate_'+displayName;
 const a=f.kind==='bjt'?{nm:name,f:0,is:p.IS,ikf:inv(p.IKF),ise:p.ISE,ne:p.NE,ikr:inv(p.IKR),isc:p.ISC,nc:p.NC,nf:p.NF,nr:p.NR,vaf:inv(p.VAF),var:inv(p.VAR),br:p.BR,cje:p.CJE,vje:p.VJE,mje:p.MJE,cjc:p.CJC,vjc:p.VJC,mjc:p.MJC,tf:p.TF,tr:p.TR}:{nm:name,f:f.kind==='jfet'?1:0,vt:p.VT,be:p.BETA,la:p.LAMBDA,cgs:f.polarity===1?p.CGS:p.CGD,cgd:f.polarity===1?p.CGD:p.CGS,sb:m.bodyDiode?1:0,dsy:0,bd:m.bodyDiode?1:0,bt:m.bodyTerminal?1:0,sbd:m.bodyDiode?1:0};
 return {...m,name,definition:'<'+(f.kind==='bjt'?'tm':'mm')+' '+attrs(a)+'/>'};
}
// Separate bench, current-limited by resistors. Signed supply and gate drive;
// P-channel VT is stored internally in normalized, not physical Vgs convention.
export function makeTransistorBench(id,parameters={},options={},state='on',point=null,displayName=null){
 need(['on','off'].includes(state),'Ungültiger Prüfzustand');
 const m=nativeDefinition(id,parameters,options,displayName),f=m.family,p=m.parameters,s=f.polarity;
 const defaultDrive=f.kind==='bjt'?(state==='on'?3:0):(f.kind==='jfet'||f.depletion?(state==='on'?0:p.VT-1):(state==='on'?p.VT+2:0));
 const drive=point===null?defaultDrive:point.driveV,supply=point===null?5:point.supplyV;
 const loadOhm=point===null?1000:point.loadOhm,driveOhm=point===null?(f.kind==='bjt'?10000:1000):point.driveOhm;
 need([drive,supply,loadOhm,driveOhm].every(v=>typeof v==='number'&&Number.isFinite(v))&&Math.abs(drive)<=25&&supply>=0&&supply<=25&&loadOhm>=10&&loadOhm<=1e9&&driveOhm>=10&&driveOhm<=1e9,'Ungültiger Kennlinien-Prüfpunkt');
 // Named candidates use the finer, measured cutoff-stability profile.
 // This is a workbench setting, not a change to native integration or model physics.
 const timeStep=displayName===null?2.5e-6:1.25e-6;
 const lines=['<cir f="1" ts="'+timeStep+'" ic="10" cb="50" pb="50" vr="5">',m.definition];
 const add=(...x)=>lines.push(elm(...x)),label=(x,y,n,dir=1)=>add('ln',[x,y,x+32*dir,y],{te:n});
 const rail=(x,y,v,n)=>{add('R',[x,y,x,y-32],{wf:0,fr:40,maxv:v,bias:0});label(x,y,n);};
 const resistor=(x,y,r,a,b)=>{add('r',[x,y,x+64,y],{r});label(x,y,a,-1);label(x+64,y,b);};
 rail(96,64,supply*s,'SUP');rail(320,64,drive*s,'DRIVE');
 add('g',[544,64,544,80]);label(544,64,'REF');
 resistor(96,160,loadOhm,'SUP','OUT');
 resistor(320,160,driveOhm,'DRIVE','CTRL');
 let seriesResistorCount=0;
 const transistor=(x,y,control,output,common)=>{
  const pins=[control,output,common],res=f.kind==='bjt'?[p.RB,p.RC,p.RE]:[0,p.RD,p.RS];
  // Fixed ohmic parasitics become explicit physical resistors. Zero is
  // a direct connection, not a numerically problematic zero-ohm element.
  const internal=pins.map((n,i)=>{
   if(!res[i])return n;
   const node='INT_'+x+'_'+i;
   resistor(x,384+i*96,res[i],n,node);seriesResistorCount++;return node;
  });
  const [baseNode,outputNode,commonNode]=internal;
  const tag=f.kind==='bjt'?'t':f.kind==='jfet'?'j':'f';
  add(tag,[x,y,x+64,y],f.kind==='bjt'?{pn:s,be:p.BF,mo:m.name}:{f:s<0?1:0,mo:m.name});
  label(x,y,baseNode,-1);
  // BJT C/E orientation changes with polarity; FET post 1 below, 2 above
  // for both polarities, but electrical source is post 2 for P-channel.
  label(x+64,y-16*s,outputNode);label(x+64,y+16*s,commonNode);
  if(m.bodyTerminal)label(x+64,y,common);
  if(f.kind!=='bjt'&&p.CDS>0){add('c',[x,720,x+64,720],{c:p.CDS,iv:0,vd:0,sr:0});label(x,720,outputNode,-1);label(x+64,720,commonNode);}
 };
 if(f.pair){transistor(96,272,'CTRL','OUT','MID');transistor(320,272,'MID','OUT','REF');}
 else transistor(96,272,'CTRL','OUT','REF');
 lines.push('</cir>');
 return {...m,driveV:drive*s,supplyV:supply*s,loadOhm,driveOhm,timeStep,seriesResistorCount,state,circuit:lines.join('\n')+'\n'};
}
