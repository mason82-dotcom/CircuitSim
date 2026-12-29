// SPDX-License-Identifier: GPL-2.0-or-later
import {families,modelSchema,makeTransistorBench} from './transistor-models.mjs';
import {parseSpiceModel,readLibrary,saveLibraryEntry,deleteLibraryEntry,exportLibrary,importLibrary} from './transistor-library.mjs';
import {commercialModels,inspectManufacturerFile} from './commercial-models.mjs';
import {powerModels,makePowerBench} from './power-mosfet.mjs';
import {powerChargeModels,makePowerChargeFixture} from './power-mosfet-charge.mjs';
import {makePowerDynamicsDemo} from './power-mosfet-dynamics.mjs';
import {makePowerMillerDemo} from './power-mosfet-miller.mjs';
const dynamicsDemo=(part,mode)=>mode.startsWith('miller-')?makePowerMillerDemo(part,mode):makePowerDynamicsDemo(part,mode);
import {deriveFixedCapacitances} from './transistor-capacitance.mjs';
import {makeSubcircuitBench} from './transistor-subckt.mjs';
import {setupNonlinearCapacitance} from './nonlinear-capacitance-ui.mjs';
import {setupRecovery} from './reverse-recovery-ui.mjs';
import {setupCurveUI} from './transistor-curves-ui.mjs';
export function setupTransistors({replaceCircuit,report,download}){
 const $=id=>document.getElementById(id),select=$('transistor-family'),fields=$('transistor-parameters'),body=$('transistor-body'),terminal=$('transistor-terminal'),status=$('transistor-status');
 for(const f of families){const o=document.createElement('option');o.value=f.id;o.textContent=f.label;select.append(o);}
 const refresh=()=>{
  const f=families.find(x=>x.id===select.value);fields.replaceChildren();
  for(const [k,s] of Object.entries(modelSchema(f.id))){
   const row=document.createElement('label'),input=document.createElement('input');
   row.textContent=k+(s.unit?' · '+s.unit:'');input.type='number';input.step='any';input.min=s.min;input.max=s.max;input.value=s.initial;input.dataset.parameter=k;input.setAttribute('aria-label',k);row.append(input);fields.append(row);
  }
  body.disabled=f.kind!=='mos';body.checked=f.kind==='mos';terminal.checked=false;terminal.disabled=!body.checked;status.textContent='Generisches Modell · keine Herstellerfreigabe';
 };
 const library=$('transistor-library'),name=$('transistor-name');
 let notes=[];
 const values=()=>{const p={};for(const input of fields.querySelectorAll('input')){if(!input.value.trim())throw Error('Leerer Parameter '+input.dataset.parameter);p[input.dataset.parameter]=Number(input.value);}return p;};
 const refreshLibrary=()=>{library.replaceChildren();const blank=document.createElement('option');blank.value='';blank.textContent='Gespeicherte Modelle …';library.append(blank);for(const m of readLibrary(localStorage)){const o=document.createElement('option');o.value=m.name;o.textContent=m.name+' · '+m.id;library.append(o);}};
 const showModel=m=>{select.value=m.id;refresh();name.value=m.name;notes=m.notes??[];for(const i of fields.querySelectorAll('input'))i.value=m.parameters[i.dataset.parameter];body.checked=m.options.bodyDiode;terminal.disabled=!body.checked;terminal.checked=m.options.bodyTerminal;status.textContent=notes.join(' ')||'Lokales Modell geladen';};
 const guarded=fn=>()=>{try{fn();}catch(e){status.textContent=String(e.message??e);report(e);}};
 const commercial=commercialModels(),commercialSelect=$('commercial-model'),commercialInfo=$('commercial-model-info');
 commercialSelect.replaceChildren(...commercial.map(m=>new Option(m.part+' · '+m.id.toUpperCase()+' · reduzierte Qucs-Quelle',m.name)));
 const selectedCommercial=()=>commercial.find(m=>m.name===commercialSelect.value);
 const commercialDetails=()=>{const m=selectedCommercial();if(m)commercialInfo.textContent=m.notes.join(' ');};
 commercialSelect.onchange=commercialDetails;
 $('commercial-load').onclick=guarded(()=>{const m=selectedCommercial();if(!m)throw Error('Modell auswählen');showModel({...m,notes:[...m.notes,'Qucs '+m.sourceRevision.slice(0,12)+' · '+m.sourceUrl]});commercialInfo.textContent=m.part+' übernommen. Modell lokal speichern oder Prüfschaltung laden.';});
 $('commercial-report').onclick=guarded(()=>{const m=selectedCommercial();if(!m)throw Error('Modell auswählen');download(m.name+'-quellbericht.json',JSON.stringify(m,null,2)+'\n','application/json');});
 commercialDetails();
 const power=powerModels(),powerSelect=$('power-model'),powerInfo=$('power-info');
 powerSelect.replaceChildren(...power.map(m=>new Option(m.part+' · statische Reduktion',m.part)));
 const powerSelected=()=>power.find(m=>m.part===powerSelect.value);
 const powerDetails=()=>{const m=powerSelected();if(m)powerInfo.textContent=m.notes.join(' ');};
 powerSelect.onchange=powerDetails;powerDetails();
 $('power-report').onclick=guarded(()=>{const m=powerSelected();if(!m)throw Error('Typ auswählen');download(m.part+'-DC-quellbericht.json',JSON.stringify(m,null,2)+'\n','application/json');});
 $('power-load').onclick=async()=>{const button=$('power-load');button.disabled=true;try{
 const b=makePowerBench(powerSelect.value,$('power-state').value);
 if(!confirm('Aktuelle Schaltung durch statische Leistungs-MOSFET-Prüfschaltung ersetzen?'))return;
 await replaceCircuit(b.circuit);powerInfo.textContent=b.part+' · '+b.state+' · DC-Prüfschaltung geladen; keine Herstellerfreigabe.';
 }catch(e){powerInfo.textContent=String(e.message??e);report(e);}finally{button.disabled=false;}};
 $('power-charge-load').onclick=async()=>{const button=$('power-charge-load');button.disabled=true;try{
 const b=makePowerChargeFixture(powerSelect.value,$('power-charge-branch').value);
 if(!confirm('Aktuelle Schaltung durch isolierte C(V)-Prüfschaltung ersetzen?'))return;
 await replaceCircuit(b.circuit);powerInfo.textContent=b.part+' · '+b.branch+' · isolierter Ladungsprüfaufbau. Kein vollständiges MOSFET-Schaltmodell.';
 }catch(e){powerInfo.textContent=String(e.message??e);report(e);}finally{button.disabled=false;}};
 $('power-charge-report').onclick=guarded(()=>{const m=powerChargeModels().find(m=>m.part===powerSelect.value);if(!m)throw Error('Typ auswählen');download(m.part+'-charge-source.json',JSON.stringify({...m,laws:Object.fromEntries(Object.entries(m.laws).map(([k,l])=>[k,l.points]))},null,2)+'\n','application/json');});
 $('power-dynamics-load').onclick=async()=>{const button=$('power-dynamics-load');button.disabled=true;try{
 const mode=$('power-dynamics-mode').value,b=dynamicsDemo(powerSelect.value,mode);
 if(!confirm('Aktuelle Schaltung durch dynamischen Leistungs-MOSFET-Prüfaufbau ersetzen?'))return;
 await replaceCircuit(b.circuit);powerInfo.textContent=b.part+' · '+(b.coupled?'Gekoppelte Diode und MOSFET, TT='+b.tt+' s':mode==='switching'?'Schaltvorgang mit gekoppelten Teilkapazitäten':'Dioden-Kommutierung, TT='+b.tt+' s')+(b.miller?' · Nichtlineares Miller-Hilfsnetz; Hilfsnetzenergie ist keine reale Verlustwärme':'')+' · experimentelle Reduktion; Start drücken.';
 }catch(e){powerInfo.textContent=String(e.message??e);report(e);}finally{button.disabled=false;}};
 $('power-dynamics-report').onclick=guarded(()=>{
 const b=dynamicsDemo(powerSelect.value,$('power-dynamics-mode').value);
 const points=b.laws?Object.fromEntries(Object.entries(b.laws).map(([k,l])=>[k,l.points])):{D1:b.law.points};
 const aux=b.miller?{...b.aux,law:undefined,circuit:undefined}:undefined;
 download(b.part+'-dynamics-model.json',JSON.stringify({...b,laws:undefined,law:undefined,auxLaws:undefined,...(b.miller?{aux}:{}),points},null,2)+'\n','application/json');
 });
 let manufacturerResult=null,scanGeneration=0;
 const manufacturerFile=$('manufacturer-file'),manufacturerCards=$('manufacturer-card'),manufacturerStatus=$('manufacturer-status'),manufacturerBlocked=$('manufacturer-blocked'),manufacturerLoad=$('manufacturer-load');
 const resetManufacturer=()=>{scanGeneration++;manufacturerResult=null;manufacturerCards.replaceChildren();manufacturerBlocked.textContent='';manufacturerLoad.disabled=true;manufacturerStatus.textContent='Datei erneut prüfen';};
 manufacturerFile.onchange=resetManufacturer;
 $('transistor-aspect').addEventListener('change',resetManufacturer);
 $('manufacturer-scan').onclick=async()=>{resetManufacturer();const generation=scanGeneration;try{
  manufacturerStatus.textContent='Datei wird lokal geprüft …';
  const result=await inspectManufacturerFile(manufacturerFile.files[0],{aspectRatio:Number($('transistor-aspect').value)});
  if(generation!==scanGeneration)return;
  manufacturerResult=result;manufacturerCards.replaceChildren(...result.supported.map((e,i)=>new Option(e.model.name+' · '+e.model.id.toUpperCase(),String(i))));
  manufacturerStatus.textContent=result.fileName+' · '+result.supported.length+' kompatible Kandidaten · '+result.blocked.length+' Sperrgründe · SHA-256 '+result.sha256;
  manufacturerBlocked.textContent=result.blocked.slice(0,100).map(e=>'Zeile '+e.line+' · '+e.name+': '+e.reason).join('\n')+(result.blocked.length>100?'\nWeitere Sperrgründe vorhanden.':'');
  manufacturerLoad.disabled=!result.supported.length;
 }catch(e){if(generation===scanGeneration){manufacturerStatus.textContent=String(e.message??e);report(e);}}};
 manufacturerLoad.onclick=guarded(()=>{const e=manufacturerResult?.supported[Number(manufacturerCards.value)];if(!e)throw Error('Kompatible Modellkarte auswählen');showModel({...e.model,notes:[...e.model.notes,'Lokale Originaldatei: '+manufacturerResult.fileName,'SHA-256: '+manufacturerResult.sha256,'Herstellerherkunft und elektrische Gleichwertigkeit nicht verifiziert.']});manufacturerStatus.textContent='Modell übernommen; Änderungen werden erst durch Speichern oder Laden der Prüfschaltung wirksam.';});
 $('transistor-spice-import').onclick=guarded(()=>showModel(parseSpiceModel($('transistor-spice').value,{aspectRatio:Number($('transistor-aspect').value)})));
 $('transistor-library-save').onclick=guarded(()=>{const entry={name:name.value,id:select.value,parameters:values(),options:{bodyDiode:body.checked,bodyTerminal:terminal.checked},notes};const exists=readLibrary(localStorage).some(m=>m.name.toLowerCase()===entry.name.toLowerCase());if(exists&&!confirm('Gespeichertes Modell überschreiben?'))return;saveLibraryEntry(localStorage,entry,{overwrite:exists});refreshLibrary();library.value=entry.name;status.textContent='Modell lokal gespeichert';});
 library.onchange=guarded(()=>{const m=readLibrary(localStorage).find(x=>x.name===library.value);if(m)showModel(m);});
 $('transistor-library-delete').onclick=guarded(()=>{if(!library.value||!confirm('Gespeichertes Modell löschen?'))return;deleteLibraryEntry(localStorage,library.value);refreshLibrary();status.textContent='Modell gelöscht';});
 select.onchange=()=>{notes=[];name.value='';refresh();};body.onchange=()=>{terminal.disabled=!body.checked;if(!body.checked)terminal.checked=false;};
 $('transistor-reset').onclick=()=>{notes=[];name.value='';refresh();};
 $('transistor-load').onclick=async()=>{
  const button=$('transistor-load');button.disabled=true;
  try{
   const p=values();
   const bench=makeTransistorBench(select.value,p,{bodyDiode:body.checked,bodyTerminal:terminal.checked},$('transistor-state').value,null,name.value.trim()||null);
   if(!confirm('Aktuelle Schaltung durch Transistor-Prüfschaltung ersetzen?'))return;
   await replaceCircuit(bench.circuit);status.textContent='Prüfschaltung geladen · Zeitschritt '+(bench.timeStep*1e6).toLocaleString('de-DE')+' µs. Start drücken; Modell im Editor editierbar.';
  }catch(e){status.textContent=String(e.message??e);report(e);}finally{button.disabled=false;}
 };
 $('transistor-backup-export').onclick=guarded(()=>download('transistor-library.json',exportLibrary(localStorage),'application/json'));
 $('transistor-backup-import').onclick=guarded(()=>{const raw=$('transistor-backup-text').value;if(!raw.trim())throw Error('Modellbackup einfügen');importLibrary(localStorage,raw);refreshLibrary();status.textContent='Modellbackup hinzugefügt (keine Überschreibung)';});
 $('subckt-load').onclick=async()=>{const button=$('subckt-load');button.disabled=true;try{
 const b=makeSubcircuitBench($('subckt-text').value,{outputPin:$('subckt-out').value.trim(),controlPin:$('subckt-control').value.trim(),commonPin:$('subckt-common').value.trim(),polarity:Number($('subckt-polarity').value)});
 if(!confirm('Aktuelle Schaltung durch experimentellen SUBCKT-Prüfaufbau ersetzen?'))return;
 await replaceCircuit(b.circuit);status.textContent=b.name+': '+b.elementCount+' Elemente, '+b.modelCount+' Modelle. Elektrische Freigabe offen.';
 }catch(e){status.textContent=String(e.message??e);report(e);}finally{button.disabled=false;}};
 $('transistor-cap-convert').onclick=guarded(()=>{
 const family=families.find(x=>x.id===select.value);if(family.kind==='bjt')throw Error('Nur FET-Modelle');
 const v=id=>{const x=$(id).value.trim();if(!x)throw Error('Alle drei Kapazitäten in pF eingeben');return Number(x)*1e-12;};
 const p=deriveFixedCapacitances({Ciss:v('transistor-ciss'),Coss:v('transistor-coss'),Crss:v('transistor-crss')});
 for(const input of fields.querySelectorAll('input'))if(Object.hasOwn(p,input.dataset.parameter))input.value=p[input.dataset.parameter];
 notes=[...notes,'Konstante Ciss/Coss/Crss-Näherung am selben Arbeitspunkt; keine Herstellerfreigabe.'].slice(-10);
 status.textContent='CGS, CGD, CDS übernommen. Nur konstante Näherung am selben Arbeitspunkt.';
 });
 setupCurveUI({getModel:()=>({id:select.value,displayName:name.value.trim()||null,parameters:values(),options:{bodyDiode:body.checked,bodyTerminal:terminal.checked}}),report,download});
 setupNonlinearCapacitance({download,report});
 setupRecovery({download,report});
 refresh();guarded(refreshLibrary)();
}
