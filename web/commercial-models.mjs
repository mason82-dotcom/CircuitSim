// SPDX-License-Identifier: GPL-2.0-or-later
import {QUCS_RECORDS,QUCS_REVISION} from './commercial-source-data.mjs';
import {normalizeModel} from './transistor-models.mjs';
import {spiceNumber,parseSpiceModel} from './transistor-library.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
const mappedBjt='IS NF NR IKF IKR VAF VAR ISE NE ISC NC BF BR RC RE RB CJE VJE MJE CJC VJC MJC TF TR'.split(' ');
export function reduceCommercialRecord(record){
 const p=record.sourceParameters,used=new Set(['Type']);
 const get=k=>{need(Object.hasOwn(p,k),'Quellparameter fehlt: '+k);used.add(k);return spiceNumber(p[k]);};
 let id,parameters,notes;
 if(record.kind==='bjt'){
  need(['npn','pnp'].includes(p.Type),'Ungültige Quellpolarität');
  id=p.Type;parameters={};
  for(const key of mappedBjt){const sk=Object.keys(p).find(k=>k.toUpperCase()===key);need(sk,'Quellparameter fehlt: '+key);parameters[key]=get(sk);}
  notes=['Reduziertes Gummel-Poon-Modell aus Qucs. RB, RC und RE als externe Festwiderstände; keine variable Basisbahn, keine Temperatur- oder Rauschvalidierung.'];
 }else if(record.kind==='jfet'){
  need(['nfet','pfet'].includes(p.Type),'Ungültige JFET-Polarität');
  const polarity=p.Type==='nfet'?1:-1;id=polarity===1?'njfet':'pjfet';
  parameters={VT:polarity*get('Vt0'),BETA:2*get('Beta'),LAMBDA:get('Lambda'),RD:get('Rd'),RS:get('Rs'),CGS:get('Cgs'),CGD:get('Cgd'),CDS:0};
  notes=['JFET-Kennlinienkandidat; BETA = 2 × Qucs-Beta. Gate-Diode bleibt CircuitJS-Standard; Kapazitäten konstant statt arbeitspunktabhängig.'];
 }else{
  need(record.kind==='mos'&&['nfet','pfet'].includes(p.Type),'Ungültige MOSFET-Polarität');
  const polarity=p.Type==='nfet'?1:-1,vt=polarity*get('Vt0'),w=get('W'),l=get('L'),ld=get('Ld');
  need(w>0&&l>2*ld,'Ungültige MOSFET-Geometrie');
  id=(polarity===1?'nmos':'pmos')+(vt<0?'d':'');
  parameters={VT:vt,BETA:get('Kp')*w/(l-2*ld),LAMBDA:get('Lambda'),RD:get('Rd'),RS:get('Rs')};
  notes=['Nur statische MOS-Level-1-Näherung; BETA = Kp × W/(L−2Ld). Body-Effekt, Gate-Widerstand, Ladungen und nichtlineare Kapazitäten nicht umgesetzt; keine Schaltzeit- oder RDS(on)-Garantie.'];
 }
 const model=normalizeModel(id,parameters);
 const omitted=Object.fromEntries(Object.entries(p).filter(([k])=>!used.has(k)));
 return {name:'Qucs_'+record.part,id,parameters:model.parameters,options:{bodyDiode:model.bodyDiode,bodyTerminal:false},
  part:record.part,sourceComponent:record.sourceComponent,contributor:record.contributor,
  sourceUrl:'https://github.com/Qucs/qucs/blob/'+QUCS_REVISION+'/'+record.sourceFile,
  sourceSchemaUrl:'https://github.com/Qucs/qucs/blob/'+QUCS_REVISION+'/'+record.sourceSchema,
  sourceRevision:QUCS_REVISION,sourceParameters:{...p},mappedSourceKeys:[...used],omitted,
  quality:'REDUCED_UNVALIDATED',notes:[...notes,'Keine Hersteller-Originalmodellkarte; keine elektrische Gleichwertigkeitsfreigabe.','Nicht übernommene Quellparameter: '+Object.keys(omitted).join(', ')+'.']};
}
export function commercialModels(){return QUCS_RECORDS.map(reduceCommercialRecord);}
// Local file preflight. Unknown directives invalidate independent-card import.
export function scanManufacturerLibrary(text,{aspectRatio=1}={}){
 need(typeof text==='string'&&text.length>0&&text.length<=2*1024*1024,'Modelldatei leer oder größer als 2 MiB');
 const entries=[],blocked=[];let card=null,depth=0,ended=false,contextBlocked=false;
 const finish=()=>{if(!card)return;const raw=card.lines.join('\n');try{const model=parseSpiceModel(raw,{aspectRatio});entries.push({line:card.line,raw,model});}catch(e){blocked.push({line:card.line,name:card.name,reason:String(e.message??e)});}card=null;};
 const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/);
 for(let i=0;i<lines.length;i++){
  const line=lines[i].trim();if(!line||line.startsWith('*'))continue;
  if(ended){contextBlocked=true;blocked.push({line:i+1,name:'Dateiende',reason:'Daten hinter .END'});continue;}
  if(/^\.subckt\b/i.test(line)){finish();depth++;blocked.push({line:i+1,name:line.split(/\s+/)[1]||'SUBCKT',reason:'Teilschaltung nur mit separater SUBCKT-Prüfung'});continue;}
  if(/^\.ends\b/i.test(line)){finish();if(depth===0){contextBlocked=true;blocked.push({line:i+1,name:'.ENDS',reason:'Kein zugehöriges SUBCKT'});}else depth--;continue;}
  if(depth>0)continue;
  if(/^\.model\b/i.test(line)){finish();card={line:i+1,name:line.split(/\s+/)[1]||'.MODEL',lines:[line]};continue;}
  if(line.startsWith('+')&&card){card.lines.push(line);continue;}
  finish();if(/^\.end\s*$/i.test(line)){ended=true;continue;}
  contextBlocked=true;blocked.push({line:i+1,name:line.slice(0,48),reason:'Nicht unterstützte Direktive oder Datenzeile'});
 }
 finish();if(depth){contextBlocked=true;blocked.push({line:lines.length,name:'SUBCKT',reason:'Fehlendes .ENDS'});}
 need(entries.length+blocked.length<=5000,'Zu viele Einträge');
 const counts=new Map();for(const e of entries){const k=e.model.name.toLowerCase();counts.set(k,(counts.get(k)||0)+1);}
 const supported=entries.filter(e=>{if(counts.get(e.model.name.toLowerCase())===1)return true;blocked.push({line:e.line,name:e.model.name,reason:'Mehrdeutiger Modellname'});return false;});
 return {supported:contextBlocked?[]:supported,blocked,contextBlocked};
}
export async function inspectManufacturerFile(file,options={}){
 need(file&&Number.isFinite(file.size)&&file.size>0&&file.size<=2*1024*1024,'Ungültige Modelldatei');
 need(globalThis.crypto?.subtle,'SHA-256 nicht verfügbar');
 const bytes=await file.arrayBuffer(),raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
 return {...scanManufacturerLibrary(raw,options),fileName:String(file.name).slice(0,180),sha256:hash};
}
