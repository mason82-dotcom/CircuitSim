// SPDX-License-Identifier: GPL-2.0-or-later
// Clean, bounded interoperability implementation. No embedded application key or original assets.
const MAX=2*1024*1024;
export const isVsp=b=>b?.length>=3&&b[0]===86&&b[1]===83&&b[2]===80;
export function inspectVsp(input){
 const b=new Uint8Array(input);
 if(!isVsp(b)||b.length<6||b.length>MAX)throw Error('Ungültiger VSP-Header');
 const version=b[3]*256+b[4],serialization=b[5],payloadBytes=b.length-6;
 const supported=version===1&&serialization===1;
 if(supported&&(payloadBytes<32||(payloadBytes-16)%16!==0))throw Error('Ungültige VSP-Blocklänge');
 return {version,serialization,payloadBytes,ivBytes:supported?16:null,ciphertextBytes:supported?payloadBytes-16:null,supported};
}
export function parseDecoded(input){
 const text=typeof input==='string'?input:new TextDecoder('utf-8',{fatal:true}).decode(input);
 if(new TextEncoder().encode(text).length>MAX)throw Error('JSON zu groß');
 const root=JSON.parse(text);
 if(!root||typeof root.name!=='string'||typeof root.content!=='string')throw Error('Kein erkanntes VoltSim-Projekt-JSON');
 const content=JSON.parse(root.content);
 if(!content||!Array.isArray(content.elements)||content.elements.length>2000)throw Error('Ungültige Elementliste');
 if(content.elements.some(e=>!e||typeof e.name!=='string'))throw Error('Ungültiger Elementdatensatz');
 return {root,content};
}
export async function decodeVsp(input,keyHex){
 const bytes=new Uint8Array(input),info=inspectVsp(bytes);
 if(!info.supported)throw Error('VSP-Schema/Serialisierung nicht unterstützt');
 if(typeof keyHex!=='string'||!/^[0-9a-f]{64}$/i.test(keyHex))throw Error('Autorisierter 32-Byte-Schlüssel als 64 Hexzeichen erforderlich');
 const raw=Uint8Array.from(keyHex.match(/../g),x=>parseInt(x,16));
 try{
  const key=await crypto.subtle.importKey('raw',raw,{name:'AES-CBC'},false,['decrypt']);
  let decrypted;
  try{decrypted=new Uint8Array(await crypto.subtle.decrypt({name:'AES-CBC',iv:bytes.slice(6,22)},key,bytes.slice(22)));}
  catch{throw Error('VSP-Entschlüsselung fehlgeschlagen');}
  if(decrypted[0]!==31||decrypted[1]!==139)throw Error('Erwarteter GZIP-Datenstrom fehlt');
  const reader=new Blob([decrypted]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const chunks=[];let total=0;
  try{while(true){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>MAX){await reader.cancel();throw Error('Entpackte Datei größer als 2 MiB');}chunks.push(value);}}
  finally{reader.releaseLock();}
  const out=new Uint8Array(total);let offset=0;for(const c of chunks){out.set(c,offset);offset+=c.length;}
  parseDecoded(out);return out;
 }finally{raw.fill(0);}
}
const coordinate=n=>Number.isSafeInteger(n)&&Math.abs(n)<=100000;
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const positive=n=>finite(n)&&n>0;
const point=(x,y)=>x+','+y;
export function convertDecoded(input){
 const {root,content}=parseDecoded(input);
 if(root.chipLayout!=null)throw Error('Chip-Layout nicht unterstützt');
 if(root.bundledPresets!==undefined&&root.bundledPresets!=='[]')throw Error('Gebündelte Modelle nicht unterstützt');
 const allowed=new Set(['Wire','Resistor','Inductor','Capacitor','ACVoltage','Post','Text']);
 const edges=[],posts=[],warnings=[],counts={};
 let textCount=0;
 for(const e of content.elements){
  if(!allowed.has(e.name))throw Error('Nicht unterstütztes Bauteil: '+e.name);
  counts[e.name]=(counts[e.name]||0)+1;
  if(e.name==='Text'){textCount++;continue;}
  if(![e.x,e.y,e.x2,e.y2].every(coordinate))throw Error('Ungültige Koordinaten');
  const p=point(e.x,e.y),q=point(e.x2,e.y2);
  if(e.name==='Post'){if(p!==q)throw Error('Mehrdeutiger Post');posts.push(p);continue;}
  if(p===q||(e.x!==e.x2&&e.y!==e.y2))throw Error('Nur gerade horizontale/vertikale Zweipole unterstützt');
  let kind,tail='';
  switch(e.name){
   case 'Wire':
    if(e.segmentPoints!==undefined&&e.segmentPoints!=='[]')throw Error('Geroutete Leitungen nicht unterstützt');
    kind='w';break;
   case 'Resistor':
    if(!positive(e.resistance))throw Error('Ungültiger Widerstand');kind='r';tail=String(e.resistance);break;
   case 'Inductor':
    if(!positive(e.inductance)||('initialCurrent' in e&&e.initialCurrent!==0)||('internalResistance' in e&&e.internalResistance!==0))throw Error('Nicht unterstütztes Spulenmodell');
    kind='l';tail=e.inductance+' 0 0';break;
   case 'Capacitor':
    if(!positive(e.capacitance)||!finite(e.initialVoltage)||e.internalResistance!==0)throw Error('Nicht unterstütztes Kondensatormodell');
    kind='c';tail=e.capacitance+' '+e.initialVoltage+' '+e.initialVoltage;break;
   case 'ACVoltage':
    if(e.waveform!==1||!positive(e.frequency)||!positive(e.maxVoltage)||e.bias!==0||e.phaseShift!==0||e.dutyCycle!==.5||e.internalResistance!==0)throw Error('Nur ideale sinusförmige AC-Quelle ohne Offset/Phase unterstützt');
    kind='v';tail='1 '+e.frequency+' '+e.maxVoltage+' 0 0 0.5';break;
  }
  edges.push({e,p,q,kind,tail});
 }
 if(!edges.length)throw Error('Keine elektrischen Elemente');
 // This first converter only accepts disjoint single-source, series loops.
 // No junction, parallel branch, crossing, overlapping edge or inferred T connection.
 const adj=new Map(),add=(k,i)=>{if(!adj.has(k))adj.set(k,[]);adj.get(k).push(i);};
 edges.forEach((v,i)=>{add(v.p,i);add(v.q,i);});
 if(posts.some(p=>!adj.has(p)))throw Error('Freier Post nicht unterstützt');
 if([...adj.values()].some(a=>a.length!==2))throw Error('Nur geschlossene unverzweigte Stromkreise unterstützt');
 for(let i=0;i<edges.length;i++)for(let j=i+1;j<edges.length;j++){
  const a=edges[i],b=edges[j];
  const ax=[Math.min(a.e.x,a.e.x2),Math.max(a.e.x,a.e.x2)],ay=[Math.min(a.e.y,a.e.y2),Math.max(a.e.y,a.e.y2)];
  const bx=[Math.min(b.e.x,b.e.x2),Math.max(b.e.x,b.e.x2)],by=[Math.min(b.e.y,b.e.y2),Math.max(b.e.y,b.e.y2)];
  const xmin=Math.max(ax[0],bx[0]),xmax=Math.min(ax[1],bx[1]),ymin=Math.max(ay[0],by[0]),ymax=Math.min(ay[1],by[1]);
  if(xmin>xmax||ymin>ymax)continue;
  const k=point(xmin,ymin);
  if(xmin!==xmax||ymin!==ymax||![a.p,a.q].includes(k)||![b.p,b.q].includes(k))throw Error('Überlappung/Kreuzung nicht unterstützt');
 }
 const visited=new Set(),grounds=new Set();
 for(let i=0;i<edges.length;i++){
  if(visited.has(i))continue;
  const group=[],todo=[i];
  while(todo.length){const n=todo.pop();if(visited.has(n))continue;visited.add(n);group.push(edges[n]);todo.push(...adj.get(edges[n].p),...adj.get(edges[n].q));}
  const sources=group.filter(e=>e.kind==='v');
  if(sources.length!==1||!group.some(e=>e.kind==='r'))throw Error('Je Stromkreis genau eine AC-Quelle und mindestens ein Widerstand erforderlich');
  grounds.add(sources[0].p);
 }
 const minx=Math.min(...edges.flatMap(v=>[v.e.x,v.e.x2])),miny=Math.min(...edges.flatMap(v=>[v.e.y,v.e.y2]));
 const coords=(x,y)=>{
  const X=(x-minx)/25*16+64,Y=(y-miny)/25*16+64;
  if(!Number.isInteger(X)||!Number.isInteger(Y)||X>16384||Y>16384)throw Error('Nur nachgewiesenes 25er-Raster unterstützt');
  return [X,Y];
 };
 const lines=['$ 1 0.000005 10.391409633455755 50 5 50'],mapping=[];
 for(const a of edges){
  const [x,y]=coords(a.e.x,a.e.y),[x2,y2]=coords(a.e.x2,a.e.y2);
  mapping.push({uid:typeof a.e.uid==='string'?a.e.uid:null,label:typeof a.e.label==='string'?a.e.label:null,index:lines.length-1,kind:a.kind});
  lines.push([a.kind,x,y,x2,y2,0,...(a.tail?[a.tail]:[])].join(' '));
  if(a.kind==='v'&&grounds.has(a.p))lines.push('g '+x+' '+y+' '+x+' '+(y+16)+' 0');
 }
 warnings.push('Je isoliertem Stromkreis ein Massebezug ergänzt; Schaltungspolarität und Modelle noch elektrisch zu prüfen.');
 if(textCount||posts.length)warnings.push(textCount+' Text- und '+posts.length+' Post-Datensätze nicht in Engine übernommen.');
 if(content.plottedValues?.length)warnings.push('Oszilloskop-Zuordnungen nicht automatisch übernommen.');
 warnings.push('Beschriftungen und UIDs in Zuordnung erhalten; nicht als Editor-Symbole übertragen. Originaldatei bleibt unverändert.');
 return {circuit:lines.join('\n')+'\n',name:root.name,counts,groundCount:grounds.size,converted:edges.length,mapping,warnings};
}
