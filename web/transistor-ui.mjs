// SPDX-License-Identifier: GPL-2.0-or-later
import {families,modelSchema,makeTransistorBench} from './transistor-models.mjs';
import {parseSpiceModel,readLibrary,saveLibraryEntry,deleteLibraryEntry,exportLibrary,importLibrary} from './transistor-library.mjs';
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
   const bench=makeTransistorBench(select.value,p,{bodyDiode:body.checked,bodyTerminal:terminal.checked},$('transistor-state').value);
   if(!confirm('Aktuelle Schaltung durch Transistor-Prüfschaltung ersetzen?'))return;
   await replaceCircuit(bench.circuit);status.textContent='Prüfschaltung geladen. Start drücken; Modell im Editor editierbar.';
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
 setupCurveUI({getModel:()=>({id:select.value,parameters:values(),options:{bodyDiode:body.checked,bodyTerminal:terminal.checked}}),report,download});
 setupNonlinearCapacitance({download,report});
 setupRecovery({download,report});
 refresh();guarded(refreshLibrary)();
}
