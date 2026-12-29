// SPDX-License-Identifier: GPL-2.0-or-later
import {auditVspNativeMappings} from './vsp-analysis.mjs';
import {makeTrimmerCandidate,makeDynamicTrimmerCandidate} from './vsp-trimmer.mjs';
export function filterComponents(rows,query='',category=''){
 const terms=query.trim().toLocaleLowerCase('de-DE').split(/\s+/).filter(Boolean);
 return rows.filter(r=>(!category||r.category===category)&&terms.every(t=>[r.id,r.label,r.category,r.categoryLabel,r.keywords].join(' ').toLocaleLowerCase('de-DE').includes(t)));
}
export function catalogCoverage(catalog){
 const ids=catalog.components.map(r=>r.id),classes=catalog.components.map(r=>r.classId??r.id),registered=new Set(catalog.registered);
 return {registered:registered.size,placeable:new Set(ids).size,missing:[...new Set(catalog.components.filter((r,i)=>!registered.has(classes[i])).map(r=>r.id))],internal:[...registered].filter(id=>!classes.includes(id))};
}
export function validateNativeLibrary(text){
 if(typeof text!=='string'||text.length<1||text.length>2*1024*1024||/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('Ungültige Modellbibliothek');
 const doc=new DOMParser().parseFromString(text,'application/xml'),root=doc.documentElement;
 if(doc.querySelector('parsererror')||root.tagName!=='cir'||root.getAttribute('lib')!=='1')throw Error('Original CircuitJS Modellbibliothek mit lib="1" erforderlich');
 const tags=new Set(['ccm','dm','tm','mm','rlm','clm','plm']);
 if(root.children.length<1||Array.from(root.children).some(e=>!tags.has(e.tagName)))throw Error('Datei enthält keine reine Modellbibliothek');
 return text;
}
export function setupNativeCatalog({getSim,report,download,focusEditor,importLibrary}){
 const $=id=>document.getElementById(id),status=$('native-catalog-status'),category=$('native-component-category'),query=$('native-component-query'),list=$('native-component-list'),models=$('native-model-list'),type=$('native-model-type');
 let components=[],groups=[],previewFrame=null,previewBusy=false;
 const previewButton=$('native-component-preview'),previewStatus=$('native-preview-status'),previewImage=$('native-preview-image'),previewFields=$('native-preview-fields');
 const updateSelection=()=>{ $('native-component-place').disabled=!list.value;previewButton.disabled=!list.value||previewBusy; };
 const option=(value,label)=>{const o=document.createElement('option');o.value=value;o.textContent=label;return o;};
 const refreshComponents=()=>{
  const selected=list.value;list.replaceChildren();
  for(const r of filterComponents(components,query.value,category.value))list.append(option(r.id,r.label+' · '+(r.categoryLabel||r.category)));
  if([...list.options].some(o=>o.value===selected))list.value=selected;
  updateSelection();
 };
 const refreshModels=()=>{
  const q=$('native-model-query').value.toLowerCase().trim(),rows=groups.flatMap(g=>g.models.map(m=>({...m,tag:g.tag})));
  models.replaceChildren();
  for(const m of rows.filter(m=>(!type.value||m.tag===type.value)&&[m.name,m.type,m.typeLabel,m.scope,m.scopeLabel].join(' ').toLowerCase().includes(q))){
   const li=document.createElement('li');li.textContent=m.name+' · '+(m.typeLabel||m.type)+' · '+(m.scopeLabel||m.scope)+(m.user?'':' · Simulationskern')+(m.shadowed?' · verdeckt':'');models.append(li);
  }
  $('native-model-count').textContent=rows.length+' Modelle in '+groups.length+' Modellgruppen';
 };
 function refresh(){
  const s=getSim();if(!s?.csCatalog)throw Error('Native Katalogschnittstelle nicht bereit');
  const data=s.csCatalog(),c=catalogCoverage(data);components=data.components;
  const old=category.value;category.replaceChildren(option('','Alle Kategorien'),...[...new Map(components.map(r=>[r.category,r.categoryLabel||r.category]))].sort((a,b)=>a[1].localeCompare(b[1],'de')).map(([v,label])=>option(v,label)));category.value=[...category.options].some(o=>o.value===old)?old:'';
  groups=s.csModels();const ot=type.value;type.replaceChildren(option('','Alle Modelltypen'),...groups.map(g=>option(g.tag,g.tag+' · '+[...new Set(g.models.map(m=>m.typeLabel||m.type))].join('/'))));type.value=[...type.options].some(o=>o.value===ot)?ot:'';
  refreshComponents();refreshModels();
  status.textContent=c.placeable+' platzierbare Menüeinträge · '+c.registered+' registrierte Klassen · '+c.internal.length+' interne/alias Klassen'+(c.missing.length?' · Nicht zugeordnet: '+c.missing.join(', '):'');
 }
 const guarded=fn=>async()=>{try{await fn();}catch(e){status.textContent=String(e.message??e);report(e);}};
 $('native-catalog-refresh').onclick=guarded(refresh);
 query.oninput=refreshComponents;category.onchange=refreshComponents;list.onchange=updateSelection;
 $('native-component-place').onclick=guarded(async()=>{const s=getSim();if(!s||!list.value)throw Error('Bauteil auswählen');if(!await s.csPrepareComponent(list.value))throw Error('Platzierung nicht aktiviert');status.textContent='Bauteil im Editor platzieren: '+(components.find(r=>r.id===list.value)?.label||list.value);focusEditor();});
 async function isolatedPreview(){
  if(!previewFrame){
   previewFrame=document.createElement('iframe');previewFrame.title='Separate CircuitJS-Bauteilvorschau';previewFrame.setAttribute('aria-hidden','true');previewFrame.tabIndex=-1;
   previewFrame.style.cssText='position:fixed;left:-12000px;top:0;width:800px;height:600px;visibility:hidden;pointer-events:none';
   previewFrame.src='./circuitjs.html?running=false&lang=de&euroResistors=true';
   document.body.append(previewFrame);
  }
  const deadline=performance.now()+20000;
  while(performance.now()<deadline){
   const s=previewFrame.contentWindow?.CircuitJS1;
   if(s?.csConstructPreview){s.setSimRunning(false);return s;}
   await new Promise(resolve=>setTimeout(resolve,50));
  }
  previewFrame.remove();previewFrame=null;throw Error('Separate Vorschau-Simulationskern nicht bereit');
 }
 previewButton.onclick=async()=>{
  if(previewBusy||!list.value)return;
  const id=list.value;previewBusy=true;updateSelection();previewImage.hidden=true;previewImage.removeAttribute('src');previewFields.replaceChildren();
  previewStatus.textContent='Originalbauteil wird geladen …';
  try{
   const s=await isolatedPreview(),p=await s.csConstructPreview(id,true);
   const add=(name,value)=>{const a=document.createElement('dt'),b=document.createElement('dd');a.textContent=name;b.textContent=value;previewFields.append(a,b);};
   add('Bauteil',components.find(r=>r.id===id)?.label||id);add('Anschlüsse',String(p.posts));
   for(const e of p.fields??[]){
    const value=e.kind==='checkbox'?(e.value?'Ja':'Nein'):e.kind==='choice'?(e.choices[e.value]??'—'):e.kind==='native-control'?'Originaldialog':e.value==null?'—':String(e.value);
    add(e.name,value+(e.disabled?' (schreibgeschützt)':''));
   }
   if(typeof p.png==='string'&&p.png.startsWith('data:image/png;base64,')&&p.png.length<2*1024*1024){previewImage.src=p.png;previewImage.hidden=false;}
   previewStatus.textContent=id+' · native Standardwerte'+(p.drawError?' · Symbol nicht verfügbar: '+p.drawError:'')+(p.fieldError?' · Parameter teilweise: '+p.fieldError:'');
  }catch(e){previewStatus.textContent=String(e.message??e);report(e);}
  finally{previewBusy=false;updateSelection();}
 };
 type.onchange=refreshModels;$('native-model-query').oninput=refreshModels;
 $('native-model-manager').onclick=guarded(()=>{const s=getSim();if(!s?.csOpenModelManager)throw Error('Simulationskern nicht bereit');focusEditor();s.csOpenModelManager();});
 $('native-model-export').onclick=guarded(()=>{const s=getSim();if(!s?.csExportUserModels)throw Error('Simulationskern nicht bereit');download('circuitjs-model-library.xml',s.csExportUserModels(),'application/xml');});
 $('native-model-import').onclick=guarded(async()=>{const text=validateNativeLibrary($('native-model-text').value);await importLibrary(text);refresh();status.textContent+=' · Bibliothek verarbeitet (Konflikte über Originaldialog)';});
 const trimmerCandidate=()=>makeTrimmerCandidate({maxCapacitance:Number($('trimmer-max').value)*1e-9,minCapacitance:Number($('trimmer-min').value)*1e-9,turnPos:Number($('trimmer-position').value)/100});
 const refreshTrimmer=()=>{try{const t=trimmerCandidate();$('trimmer-status').textContent=t.sections.map(s=>s.from+'–'+s.to+': '+(s.capacitance*1e9).toPrecision(5)+' nF').join(' · ')+(t.reversedBounds?' · Cmin > Cmax wie eingegeben beibehalten.':'');$('trimmer-export').disabled=false;}catch(e){$('trimmer-status').textContent=String(e.message??e);$('trimmer-export').disabled=true;}};
 for(const id of ['trimmer-max','trimmer-min','trimmer-position'])$(id).oninput=refreshTrimmer;
 $('trimmer-export').onclick=guarded(()=>download('trimmer-static-candidate.circuit',trimmerCandidate().xml,'application/xml'));
 refreshTrimmer();
 $('trimmer-dynamic-export').onclick=guarded(()=>{
  const t=makeDynamicTrimmerCandidate(trimmerCandidate().parameters);
  download('trimmer-dynamic-candidate.circuit',t.xml,'application/xml');
 });
 const activeGroup=$('trimmer-active-group'),liveStatus=$('trimmer-live-status');
 const refreshActive=()=>{
  const s=getSim();if(!s?.csTrimmers)throw Error('Simulationskern nicht bereit');
  const groups=new Map();
  for(const a of s.csTrimmers()){if(!groups.has(a.group))groups.set(a.group,[]);groups.get(a.group).push(a);}
  const prior=activeGroup.value;activeGroup.replaceChildren();
  for(const [id,pair] of groups){const option=document.createElement('option');option.value=id;option.textContent=id+' ('+pair.length+' Sektionen)';activeGroup.append(option);}
  if(groups.has(prior))activeGroup.value=prior;
  const pair=groups.get(activeGroup.value)??[];
  $('trimmer-live-apply').disabled=pair.length!==2;
  if(pair.length===2){$('trimmer-live-position').value=String(100*(pair[0].pending??pair[0].position));liveStatus.textContent='Aktiv: '+(pair[0].position*100).toFixed(1)+' %'+(pair[0].pending!==null?' · vorgemerkt: '+(pair[0].pending*100).toFixed(1)+' %':'');}
  else liveStatus.textContent='Kein eindeutiges dynamisches Trimmerpaar.';
 };
 $('trimmer-active-refresh').onclick=guarded(refreshActive);
 activeGroup.onchange=guarded(refreshActive);
 $('trimmer-live-apply').disabled=true;
 $('trimmer-live-apply').onclick=guarded(()=>{
  const s=getSim();if(!s?.csSetTrimmerPosition)throw Error('Simulationskern nicht bereit');
  s.csSetTrimmerPosition(activeGroup.value,Number($('trimmer-live-position').value)/100);
  refreshActive();
 });
 $('native-vsp-map-export').onclick=guarded(()=>{const s=getSim();if(!s?.csCatalog)throw Error('Simulationskern nicht bereit');const report=auditVspNativeMappings(s.csCatalog());download('voltsim-native-component-map.json',JSON.stringify(report,null,2),'application/json');status.textContent=report.sourceTypes+' bekannte VoltSim-Typen · '+report.registeredCandidates+' registrierte Zielkandidaten · keine pauschale elektrische Gleichwertigkeit.';});
 $('native-inventory-export').onclick=guarded(()=>{const s=getSim();if(!s?.csCatalog)throw Error('Simulationskern nicht bereit');download('circuitjs-native-inventory.json',JSON.stringify({catalog:s.csCatalog(),models:s.csModels()},null,2),'application/json');});
 $('native-catalog-section').addEventListener('toggle',()=>{if($('native-catalog-section').open)guarded(refresh)();});
}
