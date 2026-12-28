// SPDX-License-Identifier: GPL-2.0-or-later
import {normalizeModel} from './transistor-models.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
const scales={T:1e12,G:1e9,MEG:1e6,K:1e3,M:1e-3,U:1e-6,N:1e-9,P:1e-12,F:1e-15};
export function spiceNumber(s){
 const m=/^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:E[+-]?\d+)?)(MEG|[TGKMUNPF])?$/i.exec(s);
 need(m,'Ungültige SPICE-Zahl: '+s);
 const v=Number(m[1])*(m[2]?scales[m[2].toUpperCase()]:1);need(Number.isFinite(v),'Nicht endliche SPICE-Zahl');return v;
}
const bjtKeys=new Set('BF IS BR NF NR ISE NE ISC NC IKF IKR VAF VAR CJE VJE MJE CJC VJC MJC TF TR RB RC RE'.split(' '));
const fetKeys=new Set(['VTO','KP','BETA','LAMBDA','CGS','CGD','LEVEL','RD','RS']);
export function parseSpiceModel(text,{aspectRatio=1}={}){
 need(typeof text==='string'&&text.length<=16000,'Modellkarte zu groß');
 const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!x.startsWith('*'));
 need(lines.length&&lines.slice(1).every(x=>x.startsWith('+')),'Genau eine .MODEL-Karte, keine .SUBCKT oder weiteren Direktiven');
 const card=lines.map((l,i)=>i?l.slice(1):l).join(' ');
 const m=/^\.model\s+([a-z0-9_.-]{1,48})\s+(NPN|PNP|NMOS|PMOS|NJF|PJF)\s*\(([^()]*)\)\s*$/i.exec(card);
 need(m,'Nicht unterstützte .MODEL-Syntax oder Typ');
 const name=m[1],type=m[2].toUpperCase(),isBjt=['NPN','PNP'].includes(type),isJfet=['NJF','PJF'].includes(type);
 const p={},tokens=m[3].trim();let rest=tokens;
 while(rest){
  const pair=/^([a-z][a-z0-9_]*)\s*=\s*([^\s,]+)(?:[\s,]+|$)/i.exec(rest);
  need(pair,'Nicht unterstützte Parameter-Syntax: '+rest.slice(0,40));const k=pair[1].toUpperCase();
  need(!Object.hasOwn(p,k),'Doppelter Parameter '+k);
  need((isBjt?bjtKeys:fetKeys).has(k),'Nicht abgebildeter SPICE-Parameter '+k);
  p[k]=spiceNumber(pair[2]);rest=rest.slice(pair[0].length).trim();
 }
 let id,parameters,notes;
 if(isBjt){id=type.toLowerCase();parameters={IS:1e-16,...p};notes=['Nur unterstützter Gummel-Poon-Parametersatz; RB/RC/RE als feste externe Widerstände im Prüfaufbau; keine vollständige SPICE-Gleichwertigkeit.'];}
 else {
  need(p.LEVEL===undefined||p.LEVEL===1,'Nur LEVEL=1 unterstützt');
  need(Object.hasOwn(p,'VTO'),'Explizites VTO erforderlich');
  const polarity=type[0]==='P'?-1:1,vt=polarity*p.VTO;
  if(isJfet){need(Object.hasOwn(p,'BETA')&&!Object.hasOwn(p,'KP'),'JFET erfordert BETA und kein KP');id=polarity===1?'njfet':'pjfet';}
  else {need(Object.hasOwn(p,'KP')&&!Object.hasOwn(p,'BETA'),'MOSFET erfordert KP und kein BETA');need(typeof aspectRatio==='number'&&Number.isFinite(aspectRatio)&&aspectRatio>0&&aspectRatio<=1e4,'W/L ungültig');id=(polarity===1?'nmos':'pmos')+(vt<0?'d':'');}
  parameters={VT:vt,BETA:isJfet?2*p.BETA:p.KP*aspectRatio,LAMBDA:p.LAMBDA??0,CGS:p.CGS??0,CGD:p.CGD??0,RD:p.RD??0,RS:p.RS??0};
  notes=[isJfet?'Engine-BETA = 2 × SPICE-BETA; Gate-Diode bleibt Engine-Standard.':'Engine-BETA = KP × W/L; MOS-Level-1-Näherung, kein Body-Effekt-Modell.', 'CGS/CGD sind feste Kapazitäten; RD/RS als feste externe Widerstände; keine nichtlinearen SPICE-Kapazitätskennlinien.'];
 }
 const validated=normalizeModel(id,parameters);
 return {name,id,parameters:validated.parameters,options:{bodyDiode:validated.bodyDiode,bodyTerminal:false},notes};
}
const key='circuitsim-transistor-library-v1',validName=s=>typeof s==='string'&&/^[a-zA-Z0-9_.-]{1,48}$/.test(s);
export function validateLibraryEntry(x){
 need(x&&validName(x.name),'Modellname: 1–48 Zeichen A–Z, 0–9, Punkt, Unterstrich oder Bindestrich');
 const n=normalizeModel(x.id,x.parameters,x.options);
 return {name:x.name,id:x.id,parameters:n.parameters,options:{bodyDiode:n.bodyDiode,bodyTerminal:n.bodyTerminal},notes:Array.isArray(x.notes)?x.notes.filter(v=>typeof v==='string').slice(0,10).map(v=>v.slice(0,300)):[]};
}
export function readLibrary(storage){
 const raw=storage.getItem(key);if(!raw)return [];
 const data=JSON.parse(raw);need(data?.version===1&&Array.isArray(data.models)&&data.models.length<=100,'Ungültige Modellbibliothek');
 const models=data.models.map(validateLibraryEntry);need(new Set(models.map(m=>m.name.toLowerCase())).size===models.length,'Doppelte Modellnamen');return models;
}
export function saveLibraryEntry(storage,entry,{overwrite=false}={}){
 const x=validateLibraryEntry(entry),all=readLibrary(storage),i=all.findIndex(m=>m.name.toLowerCase()===x.name.toLowerCase());
 need(i<0||overwrite,'Modellname bereits vorhanden');
 if(i<0){need(all.length<100,'Modellbibliothek voll');all.push(x);}else all[i]=x;
 storage.setItem(key,JSON.stringify({version:1,models:all}));return all;
}
export function deleteLibraryEntry(storage,name){
 const all=readLibrary(storage).filter(x=>x.name!==name);storage.setItem(key,JSON.stringify({version:1,models:all}));return all;
}

export function exportLibrary(storage){
 return JSON.stringify({format:'circuitsim-transistor-library',version:1,models:readLibrary(storage)},null,2)+'\n';
}
export function importLibrary(storage,text,{overwrite=false}={}){
 need(typeof text==='string'&&text.length<=512000,'Modellbackup zu groß');
 const data=JSON.parse(text);
 need(data?.format==='circuitsim-transistor-library'&&data.version===1&&Array.isArray(data.models)&&data.models.length<=100,'Ungültiges Modellbackup');
 const incoming=data.models.map(validateLibraryEntry);
 need(new Set(incoming.map(m=>m.name.toLowerCase())).size===incoming.length,'Doppelte Namen im Backup');
 const all=readLibrary(storage),map=new Map(all.map(m=>[m.name.toLowerCase(),m]));
 for(const m of incoming){const k=m.name.toLowerCase();need(overwrite||!map.has(k),'Modellkonflikt: '+m.name);map.set(k,m);}
 need(map.size<=100,'Modellbibliothek voll');
 const models=[...map.values()];
 storage.setItem(key,JSON.stringify({version:1,models}));return models;
}
