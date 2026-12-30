// SPDX-License-Identifier: GPL-2.0-or-later
// Small validated settings store for the measuring tools. Anything that does not
// fit its rule is dropped, so a damaged or outdated entry falls back to the defaults.
const ok=(rule,v)=>{
 if(rule.type==='number')return typeof v==='number'&&Number.isFinite(v)&&(rule.min===undefined||v>=rule.min)&&(rule.max===undefined||v<=rule.max)&&(!rule.integer||Number.isInteger(v));
 if(rule.type==='enum')return rule.values.includes(v);
 if(rule.type==='boolean')return typeof v==='boolean';
 if(rule.type==='string')return typeof v==='string'&&v.length<=(rule.max??64);
 return false;
};
export function readSettings(storage,key,spec){
 const out={};
 try{
  const a=JSON.parse(storage.getItem(key));
  if(a&&typeof a==='object'&&!Array.isArray(a))for(const [name,rule] of Object.entries(spec))if(Object.hasOwn(a,name)&&ok(rule,a[name]))out[name]=a[name];
 }catch{/* unreadable storage or entry: defaults */}
 return out;
}
// Returns false when nothing was written (unchanged, invalid, or storage refused).
export function writeSettings(storage,key,spec,values){
 const out={};
 for(const [name,rule] of Object.entries(spec))if(Object.hasOwn(values,name)&&ok(rule,values[name]))out[name]=values[name];
 const text=JSON.stringify(out);
 try{if(storage.getItem(key)===text)return false;storage.setItem(key,text);return true;}catch{return false;}
}
// Form fields by element id: numbers, selects and checkboxes.
export function fieldValues(spec,$){
 const out={};
 for(const [id,rule] of Object.entries(spec)){
  const e=$(id);if(!e)continue;
  out[id]=rule.type==='boolean'?e.checked:rule.type==='number'?(e.value===''?NaN:Number(e.value)):e.value;
 }
 return out;
}
export function applyFields(values,spec,$){
 for(const [id,v] of Object.entries(values)){
  const e=$(id);if(!e||!spec[id])continue;
  if(spec[id].type==='boolean')e.checked=v;else e.value=String(v);
 }
}
export function browserStorage(){
 try{return globalThis.localStorage??null;}catch{return null;}
}
