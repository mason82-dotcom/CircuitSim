// SPDX-License-Identifier: GPL-2.0-or-later
export function filterComponents(rows,query='',category=''){
 const terms=query.trim().toLocaleLowerCase('de-DE').split(/\s+/).filter(Boolean);
 return rows.filter(r=>(!category||r.category===category)&&terms.every(t=>[r.id,r.label,r.category,r.keywords].join(' ').toLocaleLowerCase('de-DE').includes(t)));
}
export function catalogCoverage(catalog){
 const ids=catalog.components.map(r=>r.id),classes=catalog.components.map(r=>r.classId??r.id),registered=new Set(catalog.registered);
 return {registered:registered.size,placeable:new Set(ids).size,missing:[...new Set(catalog.components.filter((r,i)=>!registered.has(classes[i])).map(r=>r.id))],internal:[...registered].filter(id=>!classes.includes(id))};
}
export function setupNativeCatalog({getSim,report,download,focusEditor}){
 const $=id=>document.getElementById(id),status=$('native-catalog-status'),category=$('native-component-category'),query=$('native-component-query'),list=$('native-component-list'),models=$('native-model-list'),type=$('native-model-type');
 let components=[],groups=[];
 const option=(value,label)=>{const o=document.createElement('option');o.value=value;o.textContent=label;return o;};
 const refreshComponents=()=>{
  const selected=list.value;list.replaceChildren();
  for(const r of filterComponents(components,query.value,category.value))list.append(option(r.id,r.label+' · '+r.category));
  if([...list.options].some(o=>o.value===selected))list.value=selected;
  $('native-component-place').disabled=!list.value;
 };
 const refreshModels=()=>{
  const q=$('native-model-query').value.toLowerCase().trim(),rows=groups.flatMap(g=>g.models.map(m=>({...m,tag:g.tag})));
  models.replaceChildren();
  for(const m of rows.filter(m=>(!type.value||m.tag===type.value)&&[m.name,m.type,m.scope].join(' ').toLowerCase().includes(q))){
   const li=document.createElement('li');li.textContent=m.name+' · '+m.type+' · '+m.scope+(m.user?'':' · Engine')+(m.shadowed?' · verdeckt':'');models.append(li);
  }
  $('native-model-count').textContent=rows.length+' Modelle in '+groups.length+' Registry-Typen';
 };
 function refresh(){
  const s=getSim();if(!s?.csCatalog)throw Error('Native Katalogschnittstelle nicht bereit');
  const data=s.csCatalog(),c=catalogCoverage(data);components=data.components;
  const old=category.value;category.replaceChildren(option('','Alle Kategorien'),...[...new Set(components.map(r=>r.category))].sort().map(v=>option(v,v)));category.value=[...category.options].some(o=>o.value===old)?old:'';
  groups=s.csModels();const ot=type.value;type.replaceChildren(option('','Alle Modelltypen'),...groups.map(g=>option(g.tag,g.tag+' · '+[...new Set(g.models.map(m=>m.type))].join('/'))));type.value=[...type.options].some(o=>o.value===ot)?ot:'';
  refreshComponents();refreshModels();
  status.textContent=c.placeable+' platzierbare Menüeinträge · '+c.registered+' registrierte Klassen · '+c.internal.length+' interne/alias Klassen'+(c.missing.length?' · Nicht zugeordnet: '+c.missing.join(', '):'');
 }
 const guarded=fn=>async()=>{try{await fn();}catch(e){status.textContent=String(e.message??e);report(e);}};
 $('native-catalog-refresh').onclick=guarded(refresh);
 query.oninput=refreshComponents;category.onchange=refreshComponents;list.onchange=()=>{$('native-component-place').disabled=!list.value;};
 $('native-component-place').onclick=guarded(async()=>{const s=getSim();if(!s||!list.value)throw Error('Bauteil auswählen');if(!await s.csPrepareComponent(list.value))throw Error('Platzierung nicht aktiviert');status.textContent='Bauteil im Editor platzieren: '+list.value;focusEditor();});
 type.onchange=refreshModels;$('native-model-query').oninput=refreshModels;
 $('native-model-manager').onclick=guarded(()=>{const s=getSim();if(!s?.csOpenModelManager)throw Error('Engine nicht bereit');focusEditor();s.csOpenModelManager();});
 $('native-model-export').onclick=guarded(()=>{const s=getSim();if(!s?.csExportUserModels)throw Error('Engine nicht bereit');download('circuitjs-model-library.xml',s.csExportUserModels(),'application/xml');});
 $('native-inventory-export').onclick=guarded(()=>{const s=getSim();if(!s?.csCatalog)throw Error('Engine nicht bereit');download('circuitjs-native-inventory.json',JSON.stringify({catalog:s.csCatalog(),models:s.csModels()},null,2),'application/json');});
 $('native-catalog-section').addEventListener('toggle',()=>{if($('native-catalog-section').open)guarded(refresh)();});
}
