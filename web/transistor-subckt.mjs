// SPDX-License-Identifier: GPL-2.0-or-later
// Strict flat three-terminal semiconductor macro models. No expression
// evaluation, external includes, dependent sources, or implicit pin guessing.
import {parseSpiceModel,spiceNumber} from './transistor-library.mjs';
import {nativeDefinition} from './transistor-models.mjs';
import {compileBehavior} from './spice-behavior.mjs';
import {flattenSubcircuits} from './spice-hierarchy.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
const token=/^[a-z0-9_.-]{1,48}$/i;
// Basic diode only. Avalanche, nonlinear junction charge and recovery are
// intentionally rejected rather than approximated without evidence.
function parseDiodeModel(line){
 const m=/^\.model\s+([a-z0-9_.-]{1,48})\s+D\s*\(([^()]*)\)\s*$/i.exec(line);need(m,'Ungültige Diodenmodellkarte');
 const p={};let rest=m[2].trim();
 while(rest){
  const a=/^([a-z]+)\s*=\s*([^\s,]+)(?:[\s,]+|$)/i.exec(rest);need(a,'Ungültiger Diodenparameter');
  const k=a[1].toUpperCase();need(['IS','N','RS'].includes(k)&&!Object.hasOwn(p,k),'Nicht unterstützter/doppelter Diodenparameter '+k);
  p[k]=spiceNumber(a[2]);rest=rest.slice(a[0].length).trim();
 }
 const parameters={IS:1e-14,N:1,RS:0,...p};
 need(parameters.IS>=1e-20&&parameters.IS<=1e-3&&parameters.N>=.1&&parameters.N<=10&&parameters.RS>=0&&parameters.RS<=1e6,'Diodenparameter außerhalb Bereich');
 return {name:m[1],id:'diode',parameters};
}
export function parseSubcircuit(text){
 need(typeof text==='string'&&text.length<=64000,'SUBCKT-Dateigröße ungültig');
 let hierarchy=null;
 if(/^\s*\.subckt\b/gim.test(text)&&((text.match(/^\s*\.subckt\b/gim)||[]).length>1||/^\s*x[a-z0-9_.-]*\s/gim.test(text))){hierarchy=flattenSubcircuits(text);text=hierarchy.text;}
 const lines=[];
 for(const raw of text.split(/\r?\n/)){
  const s=raw.trim();if(!s||s.startsWith('*'))continue;
  if(s.startsWith('+')){need(lines.length,'Verwaiste Fortsetzung');lines[lines.length-1]+=' '+s.slice(1).trim();}
  else lines.push(s);
 }
 need(lines.length<=160,'SUBCKT zu groß');
 const models=new Map(),elements=[],seen=new Set();let name=null,pins=null,ended=false,inside=false;
 for(const line of lines){
  const words=line.split(/\s+/),head=words[0].toLowerCase();
  if(head==='.model'){
   const model=/^\.model\s+\S+\s+D\s*\(/i.test(line)?parseDiodeModel(line):parseSpiceModel(line);const k=model.name.toLowerCase();need(!models.has(k),'Doppeltes Modell '+k);
   models.set(k,model);continue;
  }
  if(head==='.subckt'){
   need(name===null&&words.length===5&&words.slice(1).every(s=>token.test(s)),'Genau ein flaches SUBCKT mit drei expliziten Pins erforderlich');
   name=words[1];pins=words.slice(2).map(s=>s.toLowerCase());need(new Set(pins).size===3,'Doppelte SUBCKT-Pins');inside=true;continue;
  }
  if(head==='.ends'){
   need(inside&&words.length<=2&&(words.length===1||words[1].toLowerCase()===name.toLowerCase()),'Ungültiges .ENDS');inside=false;ended=true;continue;
  }
  need(inside&&!ended,'Nicht unterstützte Direktive: '+head);
  need(token.test(head)&&!seen.has(head),'Ungültiger oder doppelter Elementname');seen.add(head);
  const kind=head[0];need(['r','c','l','d','q','j','m','e','g','f','h','v','b'].includes(kind),'Nicht unterstütztes SUBCKT-Element '+head);
  if(kind==='b'){
   const a=/^\S+\s+(\S+)\s+(\S+)\s+(.+)$/.exec(line);need(a&&a.slice(1,3).every(x=>token.test(x)),'Ungültige B-Quelle');
   const b=compileBehavior(a[3]),out=a.slice(1,3).map(x=>x.toLowerCase());
   elements.push({name:head,kind,nodes:[...out,...b.refs],behavior:b});continue;
  }
  if(['e','g','f','h','v'].includes(kind)){
   const n=kind==='e'||kind==='g'?4:2;
   const expected=n+2+(kind==='f'||kind==='h'?1:0);
   need(words.length===expected&&words.slice(1,n+1).every(x=>token.test(x)),'Ungültige gesteuerte Quelle '+head);
   const nodes=words.slice(1,n+1).map(x=>x.toLowerCase()),value=spiceNumber(words.at(-1));
   need(Math.abs(value)<=1e9,'Quellenparameter außerhalb Bereich');
   if(kind==='v')need(value===0,'Nur 0-V-Strommessquellen unterstützt');
   if(kind==='f'||kind==='h')need(token.test(words[3]),'Ungültige Messquellenreferenz');
   elements.push({name:head,kind,nodes,value,...(['f','h'].includes(kind)?{sensor:words[3].toLowerCase()}: {})});continue;
  }
  const n=['r','c','l','d'].includes(kind)?2:kind==='m'?4:3;
  need(words.length===n+2&&words.slice(1,1+n).every(x=>token.test(x)),'Ungültige Pinzahl/Parameter: '+head);
  const nodes=words.slice(1,1+n).map(x=>x.toLowerCase());
  if(['r','c','l'].includes(kind)){const value=spiceNumber(words.at(-1)),max=kind==='r'?1e12:kind==='c'?10:1e6;need(value>0&&value<=max,'Ungültiges passives Bauteil');elements.push({name:head,kind,nodes,[kind==='r'?'resistance':'value']:value});}
  else {need(token.test(words.at(-1)),'Ungültiger Modellname');elements.push({name:head,kind,nodes,model:words.at(-1).toLowerCase()});}
 }
 need(name&&ended&&!inside&&elements.length>=1&&elements.length<=64&&models.size<=32,'Unvollständiges SUBCKT');
 const active=elements.filter(e=>['q','j','m','d'].includes(e.kind));need(active.some(e=>e.kind!=='d'),'Kein Transistor');
 for(const e of active){
  const m=models.get(e.model);need(m,'Fehlendes Modell '+e.model);
  need(e.kind==='d'?m.id==='diode':e.kind==='q'?['npn','pnp'].includes(m.id):e.kind==='j'?['njfet','pjfet'].includes(m.id):['nmos','pmos','nmosd','pmosd'].includes(m.id),'Modelltyp passt nicht: '+e.name);
  if(e.kind==='m')need(e.nodes[2]===e.nodes[3],'MOS-Bulk muss mit Source verbunden sein; Body-Effekt nicht implementiert');
 }
 // For F/H, replace one named ideal 0-V sensor by the native controlled
 // source's integrated 0-V measurement branch. Shared sensors are rejected.
 const sensors=new Map(elements.filter(e=>e.kind==='v').map(e=>[e.name,e]));
 const usedSensors=new Set();
 for(const e of elements.filter(e=>['f','h'].includes(e.kind))){
  const v=sensors.get(e.sensor);need(v&&!usedSensors.has(v.name),'Fehlende oder mehrfach referenzierte 0-V-Messquelle '+e.sensor);
  need(v.nodes[0]!==v.nodes[1],'Kurzgeschlossene Messquelle');
  usedSensors.add(v.name);e.senseNodes=[...v.nodes];
 }
 need(usedSensors.size===sensors.size,'Unbenutzte 0-V-Messquelle');
 const used=new Set(elements.flatMap(e=>e.nodes));need(pins.every(p=>used.has(p)),'Unbenutzter externer Anschluss');
 need(!used.has('0')||pins.includes('0'),'Interne globale Masse nicht unterstützt');
 const connected=new Set([pins[0]]);for(let i=0;i<used.size;i++)for(const e of elements)if(e.nodes.some(n=>connected.has(n)))e.nodes.forEach(n=>connected.add(n));
 need(connected.size===used.size,'Isoliertes Teilnetz');
 return {name,pins,elements,models:[...models.values()],hierarchy:hierarchy?{definitionCount:hierarchy.definitionCount,expandedElementCount:hierarchy.expandedElementCount}:null};
}
const attrs=o=>Object.entries(o).map(([k,v])=>k+'="'+v+'"').join(' ');
const elm=(tag,x,a={})=>'<'+tag+' '+attrs({x:x.join(' '),f:0,...a})+'/>';
export function makeSubcircuitBench(text,{outputPin,controlPin,commonPin,polarity,driveV=3,supplyV=5,loadOhm=1000,driveOhm=10000}={}){
 const sub=parseSubcircuit(text);
 const pins=[outputPin,controlPin,commonPin].map(x=>typeof x==='string'?x.toLowerCase():'');
 need(new Set(pins).size===3&&pins.every(x=>sub.pins.includes(x)),'Explizite C/D, B/G, E/S-Pinzuordnung erforderlich');
 need([1,-1].includes(polarity),'Polarität explizit wählen');
 need([driveV,supplyV,loadOhm,driveOhm].every(x=>typeof x==='number'&&Number.isFinite(x))&&Math.abs(driveV)<=25&&supplyV>=0&&supplyV<=25&&loadOhm>=10&&loadOhm<=1e9&&driveOhm>=10&&driveOhm<=1e9,'Ungültige Prüfquellen');
 const names=new Map(pins.map((n,i)=>[n,['OUT','CTRL','REF'][i]]));
 const net=n=>{if(!names.has(n))names.set(n,'NET_'+names.size);return names.get(n);};
 const models=new Map(),defs=[];
 for(const [i,m] of sub.models.entries()){
  const name='cs_sub_'+i;
  if(m.id==='diode'){const p=m.parameters;defs.push('<dm '+attrs({nm:name,f:0,is:p.IS,rs:p.RS,n:p.N,bv:0})+'/>');models.set(m.name.toLowerCase(),{...m,name});continue;}
  const d=nativeDefinition(m.id,m.parameters,m.options);
  defs.push(d.definition.replace('nm="'+d.name+'"','nm="'+name+'"'));models.set(m.name.toLowerCase(),{...d,name});
 }
 const lines=['<cir f="1" ts="0.0000025" ic="10" cb="50" pb="50" vr="5">',...defs];
 const add=(...x)=>lines.push(elm(...x)),label=(x,y,n,dir=1)=>add('ln',[x,y,x+32*dir,y],{te:n});
 const rail=(x,y,v,n)=>{add('R',[x,y,x,y-32],{wf:0,fr:40,maxv:v,bias:0});label(x,y,n);};
 let placed=0;
 const slot=()=>{const i=placed++;return [96+(i%3)*224,160+Math.floor(i/3)*112];};
 const resistor=(r,a,b)=>{const [x,y]=slot();add('r',[x,y,x+64,y],{r});label(x,y,a,-1);label(x+64,y,b);};
 rail(96,64,supplyV*polarity,'SUP');rail(320,64,driveV*polarity,'DRIVE');add('g',[544,64,544,80]);label(544,64,'REF');
 resistor(loadOhm,'SUP','OUT');resistor(driveOhm,'DRIVE','CTRL');
 for(const e of sub.elements){
  if(e.kind==='r'){resistor(e.resistance,...e.nodes.map(net));continue;}
  if(e.kind==='v')continue;
  if(e.kind==='b'){
   const [x,y]=slot(),[outp,outn,inp,inn]=e.nodes.map(net),voltage=e.behavior.mode==='V';
   // Current source orientation is the same as the calibrated G path.
   const expression=voltage?e.behavior.expression:'-('+e.behavior.expression+')';
   add(voltage?'VCVS':'VCCS',[x,y,x+48,y],{f:1,ic:2,ex:expression});
   label(x,y,inp,-1);label(x,y+16,inn,-1);label(x+48,y,outp);label(x+48,y+16,outn);continue;
  }
  if(['e','g','f','h'].includes(e.kind)){
   const [x,y]=slot(),[outp,outn]=e.nodes.map(net);
   const currentControlled=e.kind==='f'||e.kind==='h';
   const [inp,inn]=(currentControlled?e.senseNodes:e.nodes.slice(2)).map(net);
   const tag=({e:'VCVS',g:'VCCS',f:'CCCS',h:'CCVS'})[e.kind];
   // Small ChipElm: west posts (x,y),(x,y+16); east posts x+48.
   // Current input branch positive direction follows SPICE V+ to V-;
   // G polarity verified by CI 52368488280: +1 mS produced 8 V\n   // rather than 2 V on the independent test. Invert G; F pending.
   const gain=['f','g'].includes(e.kind)?-e.value:e.value;
   const expression=currentControlled?'('+gain+')*a':'('+gain+')*(a-b)';
   add(tag,[x,y,x+48,y],{f:1,ic:2,ex:expression});
   label(x,y,inp,-1);label(x,y+16,inn,-1);label(x+48,y,outp);label(x+48,y+16,outn);continue;
  }
  if(['c','l','d'].includes(e.kind)){
   const [x,y]=slot(),a=e.kind==='c'?{c:e.value,iv:0,sr:0}:e.kind==='l'?{l:e.value,ic:0,sr:0}:{mo:models.get(e.model).name};
   add(e.kind,[x,y,x+64,y],a);label(x,y,net(e.nodes[0]),-1);label(x+64,y,net(e.nodes[1]));continue;
  }
  const m=models.get(e.model),p=m.parameters,s=m.family.polarity;
  // SPICE terminal order: Q C B E; J D G S; M D G S B.
  const [out,ctrl,common]=e.nodes.map(net);
  const serial=[out,ctrl,common],rs=e.kind==='q'?[p.RC,p.RB,p.RE]:[p.RD,0,p.RS];
  const inner=serial.map((n,i)=>{if(!rs[i])return n;const k='SER_'+placed+'_'+i;resistor(rs[i],n,k);return k;});
  const [x,y]=slot(),tag=e.kind==='q'?'t':e.kind==='j'?'j':'f';
  add(tag,[x,y,x+64,y],e.kind==='q'?{pn:s,be:p.BF,mo:m.name}:{f:s<0?1:0,mo:m.name});
  label(x,y,inner[1],-1);label(x+64,y-16*s,inner[0]);label(x+64,y+16*s,inner[2]);
  if(e.kind!=='q'&&p.CDS>0){const [cx,cy]=slot();add('c',[cx,cy,cx+64,cy],{c:p.CDS,iv:0,vd:0,sr:0});label(cx,cy,inner[0],-1);label(cx+64,cy,inner[2]);}
 }
 lines.push('</cir>');
 return {name:sub.name,pins:sub.pins,elementCount:sub.elements.length,modelCount:sub.models.length,hierarchy:sub.hierarchy,circuit:lines.join('\n')+'\n',experimental:true};
}
