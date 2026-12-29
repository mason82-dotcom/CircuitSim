// SPDX-License-Identifier: GPL-2.0-or-later
// Experimental discrete regulator: explicit orthogonal BJT ports and exact net labels.
import {parseDecoded} from './vsp.mjs';
import {anchor,source,writer} from './vsp-isolated.mjs';
import {resolveNamedNets} from './vsp-named-nets.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
const num=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
export function bjtPorts(e){
 const a=anchor(e),b=anchor(e,true);
 need(['NTransistor','PTransistor'].includes(e.name)&&Math.abs(b[0]-a[0])===50&&a[1]===b[1]&&e.height===25&&(e.is_flipped??false)===(b[0]<a[0])&&num(e.beta,1,10000),'BJT-Geometrie/Modell nicht unterstützt');
 const sign=e.name==='NTransistor'?1:-1;
 // Candidate semantics: NPN collector above, PNP below; horizontal mirrored
 // source records reverse the base direction, not the vertical C/E order.
 return [a,[b[0],b[1]-25*sign],[b[0],b[1]+25*sign]];
}
export function convertDiscreteRegulator(input){
 const {root,content}=parseDecoded(input),items=content.elements;
 need(root.chipLayout==null&&(root.bundledPresets===undefined||root.bundledPresets==='[]'),'Benutzerdefinierte Modelle nicht unterstützt');
 const passive=['Resistor','Capacitor','ZenerDiode'],bjt=['NTransistor','PTransistor'],markers=['Wire','Post','Text','NamedNode'];
 need(items.length<=200&&items.every(e=>[...passive,...bjt,...markers,'Rail','Ground','Probe'].includes(e.name)),'Nicht unterstütztes diskretes Bauteil/Netzgröße');
 need(items.filter(e=>!markers.includes(e.name)).every(e=>(e.flags??0)===0),'Nicht unterstützte Bauteilflags');
 const by=t=>items.map((e,i)=>({e,i})).filter(x=>x.e.name===t);
 const one=t=>{const a=by(t);need(a.length===1,'Genau ein '+t+' erforderlich');return a[0];};
 const rail=one('Rail'),ground=one('Ground'),probe=one('Probe'),qs=[...by('NTransistor'),...by('PTransistor')];
 need(qs.length>=1&&qs.length<=32&&by('Resistor').length>=1&&ground.e.symbolType===0&&probe.e.type==='VOLT'&&probe.e.enable_display===true,'Diskrete Reglerfamilie abweichend');
 const tail=source(rail.e,0);
 const ports=items.map(e=>{
  if(markers.includes(e.name))return [];
  if(bjt.includes(e.name))return bjtPorts(e);
  const a=anchor(e),b=anchor(e,true);
  if(['Rail','Ground','Probe'].includes(e.name))return [a];
  need((a[0]===b[0])!==(a[1]===b[1]),'Bauteilachse nicht unterstützt');
  if(e.name==='Resistor')need(num(e.resistance,.001,1e12),'Widerstandsmodell ungültig');
  if(e.name==='Capacitor')need(num(e.capacitance,1e-15,10)&&num(e.initialVoltage,-1000,1000)&&e.internalResistance===0,'Kondensatormodell nicht unterstützt');
  if(e.name==='ZenerDiode'){
   const d=e.parameters;
   need(d&&d.name==null&&d.metadata===0&&num(d.saturationCurrent,1e-18,1e-4)&&num(d.seriesResistance,0,1e6)&&num(d.emissionCoefficient,.1,10)&&num(d.breakdownVoltage,.1,100)&&d.breakdownVoltage===e.breakdown_voltage&&num(d.forwardCurrent,1e-12,100),'Zener-Modell nicht unterstützt');
  }
  return [a,b];
 });
 const g=resolveNamedNets(items,ports,{explicitCrossings:true}),pn=x=>g.pinNets[x.i];
 const names=Object.fromEntries(g.namedGroups.map(n=>[n.name,n.target]));
 need(g.namedGroups.length===3&&['in','gnd','out'].every(n=>Object.hasOwn(names,n))&&new Set(Object.values(names)).size===3,'Regler-Netznamen abweichend');
 need(pn(rail)[0]===names.in&&pn(ground)[0]===names.gnd&&pn(probe)[0]===names.out,'Versorgung/Masse/Ausgang abweichend');
 need(qs.some(q=>pn(q).slice(1).includes(names.out)),'Ausgang ohne Kollektor-/Emitteranschluss');
 for(let i=0;i<items.length;i++){
  const n=g.pinNets[i],e=items[i];
  if(passive.includes(e.name))need(n[0]!==n[1],'Kurzgeschlossenes Passivbauteil');
  if(bjt.includes(e.name))need(n[0]!==n[2]&&n[1]!==n[2],'Kurzgeschlossener BJT-Emitter');
 }
 // All nets must have a conductive component path to one reference (ignoring
 // operating-point conduction state). A disconnected subgraph is rejected.
 const reachable=new Set([names.gnd,names.in]);
 for(let k=0;k<g.nets.length;k++)for(const n of g.pinNets)if(n.some(v=>reachable.has(v)))n.forEach(v=>reachable.add(v));
 need(reachable.size===g.nets.length&&reachable.has(names.out),'Isoliertes Teilnetz');
 const maxTimeStep=2.5e-6;
 const w=writer('DISC_',maxTimeStep),{emit,lab,two}=w;
 const modelNames=new Set();
 const zmodel=e=>{const d=e.parameters,v=[d.saturationCurrent,d.seriesResistance,d.emissionCoefficient,d.breakdownVoltage,d.forwardCurrent],name='vsp_disc_z_'+v.map(n=>String(n).replace(/[^a-zA-Z0-9]/g,c=>c==='-'?'m':'p')).join('_');if(!modelNames.has(name)){w.model(name,v);modelNames.add(name);}return name;};
 let k=0;
 for(let i=0;i<items.length;i++){
  const e=items[i],n=g.pinNets[i];if(!n.length)continue;
  const x=96+(k%4)*224,y=64+Math.floor(k/4)*112;k++;
  const a=[x,y],b=[x+64,y];
  if(e.name==='Rail'){emit(e,'R',a,[x,y-32],0,tail);lab(a,n[0]);}
  else if(e.name==='Ground'){emit(e,'g',a,[x,y+16],0);lab(a,n[0]);}
  else if(e.name==='Probe'){two(e,'p',a,b,n[0],names.gnd,3,'0 0 0');}
  else if(e.name==='Resistor')two(e,'r',a,b,...n,0,String(e.resistance));
  else if(e.name==='Capacitor')two(e,'c',a,b,...n,0,[e.capacitance,e.initialVoltage,e.initialVoltage].join(' '));
  else if(e.name==='ZenerDiode')two(e,'z',a,b,...n,2,zmodel(e));
  else{
   const sign=e.name==='NTransistor'?1:-1;
   emit(e,'t',a,b,0,[sign,0,0,e.beta,'default'].join(' '));
   lab(a,n[0],-1);lab([b[0],y-16*sign],n[1]);lab([b[0],y+16*sign],n[2]);
  }
 }
 const result=w.finish({nets:()=>g.nets,segments:{length:g.wireSegments}},Object.fromEntries(g.nets.map(n=>[n.name,n.name])),[
  'Diskreter Regler: B/C/E aus horizontaler Geometrie, is_flipped und Transistortyp abgeleitet; NPN/PNP-Beta erhalten, interne Kennlinie Engine-Standard. Keine VoltSim-Laufzeitverifikation.',
  'Nur explizite Verbindungen und exakt gleiche Netznamen. Reine Leitungskreuzungen ohne Eck-/Endpunkt bleiben getrennt; redundante Überlappungen nur bei bereits verbundenen Netzen akzeptiert.',
  'Maximaler Zeitschritt 2,5 µs: gezielte Verfeinerung wegen beobachteter Schrittweitenabhängigkeit. Keine allgemeine Konvergenzgarantie.',
  'Ausgangsprobe als idealer Zweipol gegen Originalmasse. Text und ursprüngliche Anordnung nicht übernommen. Keine Garantie einer 5-V-Regelung, Laststabilität oder elektrischen Originalgleichheit.'
 ]);
 return {...result,modelDetails:{maxTimeStep,namedGroups:g.namedGroups,geometryNetCount:g.geometryNetCount,geometryEvidence:g.geometryEvidence,sourcePinCount:ports.reduce((n,p)=>n+p.length,0),sourceBjtCount:qs.length,sourceBjtModelVerified:false,inputNode:'DISC_'+names.in,outputNode:'DISC_'+names.out,groundNode:'DISC_'+names.gnd}};
}
