// SPDX-License-Identifier: GPL-2.0-or-later
// Read-only bounded inspection of KiCad 6+ schematic S-expressions.
// Reference: https://dev-docs.kicad.org/en/file-formats/sexpr-schematic/
import {isVsp,inspectVsp,parseDecoded} from './vsp.mjs';
import {analyzeDecoded} from './vsp-analysis.mjs';
const MAX_BYTES=2*1024*1024,MAX_TOKENS=250000,MAX_DEPTH=96;
export function parseSExpression(text){
 if(typeof text!=='string'||new TextEncoder().encode(text).length>MAX_BYTES)throw Error('Schaltplan zu groß');
 const stack=[],roots=[];let i=0,tokens=0;
 const push=x=>{if(++tokens>MAX_TOKENS)throw Error('Zu viele S-Expression-Datensätze');(stack.at(-1)||roots).push(x);};
 while(i<text.length){
  const c=text[i];
  if(/\s/.test(c)){i++;continue;}
  if(c==='('){if(stack.length>=MAX_DEPTH)throw Error('Zu tiefe Verschachtelung');const a=[];push(a);stack.push(a);i++;continue;}
  if(c===')'){if(!stack.length)throw Error('Unerwartete schließende Klammer');stack.pop();i++;continue;}
  if(!stack.length)throw Error('Daten außerhalb des Wurzelelements');
  if(c==='"'){
   i++;let s='',closed=false;
   while(i<text.length){const x=text[i++];if(x==='"'){closed=true;break;}
    if(x==='\\'){if(i===text.length)throw Error('Unvollständige Escape-Sequenz');const e=text[i++];s+=e==='n'?'\n':e==='r'?'\r':e==='t'?'\t':e==='"'||e==='\\'?e:'\\'+e;}
    else s+=x;
   }
   if(!closed)throw Error('Nicht abgeschlossene Zeichenkette');push(s);continue;
  }
  let j=i;while(i<text.length&&!/[\s()"]/.test(text[i]))i++;
  if(i===j)throw Error('Ungültiges Token');push(text.slice(j,i));
 }
 if(stack.length||roots.length!==1||!Array.isArray(roots[0]))throw Error('Ungültige S-Expression-Wurzel');
 return roots[0];
}
const children=(a,k)=>a.filter(x=>Array.isArray(x)&&x[0]===k);
const first=(a,k)=>children(a,k)[0]||[];
const scalar=(a,k)=>typeof first(a,k)[1]==='string'?first(a,k)[1]:null;
const num=x=>typeof x==='string'&&x.trim()!==''&&Number.isFinite(Number(x))?Number(x):null;
function xy(a){return a.length>=3&&num(a[1])!==null&&num(a[2])!==null?[num(a[1]),num(a[2])]:null;}
export function inspectKiCad(text){
 const root=parseSExpression(text.trim());
 if(root[0]!=='kicad_sch')throw Error('Kein KiCad-Schaltplan');
 const symbols=children(root,'symbol').map(s=>{
  const properties=children(s,'property');
  const property=k=>{const p=properties.find(x=>x[1]===k);return typeof p?.[2]==='string'?p[2]:null;};
  const at=first(s,'at');
  return {libId:scalar(s,'lib_id'),reference:property('Reference'),value:property('Value'),position:xy(at),angle:num(at[3]),unit:num(first(s,'unit')[1])};
 });
 const wires=children(root,'wire').map(w=>children(first(w,'pts'),'xy').map(xy));
 const junctions=children(root,'junction').map(j=>xy(first(j,'at')));
 const labelTypes=['label','global_label','hierarchical_label'];
 const labels=labelTypes.flatMap(kind=>children(root,kind).map(l=>({kind,name:typeof l[1]==='string'?l[1]:null,position:xy(first(l,'at'))})));
 const warnings=[];
 if(children(root,'sheet').length)warnings.push('Hierarchische Teilschaltungen nicht aufgelöst.');
 if(children(root,'bus').length||children(root,'bus_entry').length)warnings.push('Busse nicht elektrisch aufgelöst.');
 if(symbols.some(s=>!s.libId||!s.position))warnings.push('Unvollständige Symbolinstanzen.');
 if(wires.some(w=>w.length!==2||w.some(p=>p===null)))warnings.push('Unvollständige Leitungskoordinaten.');
 warnings.push('Keine Pin-/Netzzuordnung oder Simulationsmodelle rekonstruiert.');
 return {format:'KiCad-Schematic',version:scalar(root,'version'),generator:scalar(root,'generator'),symbols,wires,junctions,labels,sheets:children(root,'sheet').length,buses:children(root,'bus').length,warnings};
}
export function inspectOriginal(bytes){
 const b=new Uint8Array(bytes),header=Array.from(b.slice(0,32),x=>x.toString(16).padStart(2,'0')).join(' ');
 if(b.length>MAX_BYTES)throw Error('Originaldatei zu groß');
 if(isVsp(b))return {kind:'vsp',header,...inspectVsp(b)};
 let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(b).trim();}catch{return {kind:'binary',header};}
 if(/^\(kicad_sch(?:\s|\()/.test(text))return {kind:'kicad',header,...inspectKiCad(text)};
 if(/^[{\[]/.test(text)){try{const project=parseDecoded(text);return {kind:'voltsim-json',header,name:project.root.name,records:project.content.elements.length,analysis:analyzeDecoded(text)};}catch{/* generic JSON */}try{const data=JSON.parse(text);return {kind:'json',header,root:Array.isArray(data)?'array':typeof data,keys:Array.isArray(data)?[]:Object.keys(data).slice(0,100),length:Array.isArray(data)?data.length:null};}catch{/* unknown format */}}
 return {kind:'unknown',header};
}
