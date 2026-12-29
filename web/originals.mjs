// SPDX-License-Identifier: GPL-2.0-or-later
// User-supplied original exports. Identification is heuristic, not format conversion.
import {isVsp} from './vsp.mjs';
export const MAX_ORIGINAL=2*1024*1024,MAX_TOTAL=32*1024*1024,MAX_RECORDS=100;
const DB='circuitsim-originals-v1',STORE='files';
export function detectFormat(bytes){
 const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
 if(isVsp(b))return 'VoltSim VSP';
 if(b[0]===0x50&&b[1]===0x4b&&((b[2]===3&&b[3]===4)||(b[2]===5&&b[3]===6)||(b[2]===7&&b[3]===8)))return 'ZIP-Container';
 if(b[0]===0x1f&&b[1]===0x8b)return 'GZIP-Container';
 if(new TextDecoder().decode(b.slice(0,16))==='SQLite format 3\0')return 'SQLite-Datenbank';
 let t;try{t=new TextDecoder('utf-8',{fatal:true}).decode(b).trim();}catch{return 'Binär / unbekannt';}
 if(/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(t))return 'Binär / unbekannt';
 if(/^\(kicad_sch(?:\s|\()/.test(t))return 'KiCad-Schaltplan (Verdacht)';
 if(/^\$\s+\d+\s+/.test(t))return 'CircuitJS-Text (Verdacht)';
 if(/^(?:<\?xml[^>]*\?>\s*)?<cir(?:\s|>)/.test(t))return 'CircuitJS-XML (Verdacht)';
 if(/^[{\[]/.test(t)){try{JSON.parse(t);return 'JSON';}catch{return 'Text / unbekannt';}}
 if(t.startsWith('<'))return 'XML/Markup (Verdacht)';
 return 'Text / unbekannt';
}
export function encodeBase64(bytes){
 let s='';for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(s);
}
export function decodeBase64(s){
 if(typeof s!=='string'||s.length>Math.ceil(MAX_ORIGINAL/3)*4||s.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(s))throw Error('Ungültige Originaldatei');
 const data=Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 if(!data.length||data.length>MAX_ORIGINAL)throw Error('Originaldatei leer oder größer als 2 MiB');
 return data;
}
export async function makeOriginal(name,bytes,source=''){
 if(typeof name!=='string'||!name.trim()||name.length>255)throw Error('Ungültiger Dateiname');
 const data=new Uint8Array(bytes);
 if(!data.length||data.length>MAX_ORIGINAL)throw Error('Originaldatei leer oder größer als 2 MiB');
 source=source.trim();
 if(source.length>1000)throw Error('Quellangabe zu lang');
 if(source){let u;try{u=new URL(source);}catch{throw Error('Ungültiger Quelllink');}if(!['https:','http:'].includes(u.protocol)||u.username||u.password)throw Error('Nur HTTP(S)-Quelllinks ohne Zugangsdaten');}
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
 return {hash,name,source,format:detectFormat(data),size:data.length,data,added:new Date().toISOString()};
}
export function checkQuota(records,entry){
 if(records.some(x=>x.hash===entry.hash))throw Error('Datei mit identischer SHA-256 bereits archiviert');
 if(records.length>=MAX_RECORDS||records.reduce((n,x)=>n+x.size,0)+entry.size>MAX_TOTAL)throw Error('Originalarchiv voll (100 Dateien / 32 MiB)');
}
function open(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB,1);
  req.onupgradeneeded=()=>req.result.createObjectStore(STORE,{keyPath:'hash'});
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Originalarchiv durch anderes Fenster blockiert'));
 });
}
export async function listOriginals(){
 const db=await open();try{return await new Promise((resolve,reject)=>{
  const req=db.transaction(STORE).objectStore(STORE).getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });}finally{db.close();}
}
export async function addOriginal(record){
 const db=await open();try{await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),req=store.getAll();let failure;
  req.onsuccess=()=>{try{checkQuota(req.result,record);store.add(record);}catch(e){failure=e;tx.abort();}};
  tx.oncomplete=resolve;tx.onabort=()=>reject(failure||tx.error||Error('Archivierung abgebrochen'));tx.onerror=()=>reject(failure||tx.error||Error('Archivierung fehlgeschlagen'));
 });}finally{db.close();}
}
export async function removeOriginal(hash){
 const db=await open();try{await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).delete(hash);tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('Löschen abgebrochen'));tx.onerror=()=>reject(tx.error);
 });}finally{db.close();}
}
export function safeFilename(name){
 return name.replace(/[^A-Za-z0-9._-]/g,'_').replace(/^\.+/,'').slice(0,100)||'original.bin';
}
