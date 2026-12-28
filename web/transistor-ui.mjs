// SPDX-License-Identifier: GPL-2.0-or-later
import {families,modelSchema,makeTransistorBench} from './transistor-models.mjs';
export function setupTransistors({replaceCircuit,report}){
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
 select.onchange=refresh;body.onchange=()=>{terminal.disabled=!body.checked;if(!body.checked)terminal.checked=false;};
 $('transistor-reset').onclick=refresh;
 $('transistor-load').onclick=async()=>{
  const button=$('transistor-load');button.disabled=true;
  try{
   const p={};for(const input of fields.querySelectorAll('input')){if(!input.value.trim())throw Error('Leerer Parameter '+input.dataset.parameter);p[input.dataset.parameter]=Number(input.value);}
   const bench=makeTransistorBench(select.value,p,{bodyDiode:body.checked,bodyTerminal:terminal.checked},$('transistor-state').value);
   if(!confirm('Aktuelle Schaltung durch Transistor-Prüfschaltung ersetzen?'))return;
   await replaceCircuit(bench.circuit);status.textContent='Prüfschaltung geladen. Start drücken; Modell im Editor editierbar.';
  }catch(e){status.textContent=String(e.message??e);report(e);}finally{button.disabled=false;}
 };
 refresh();
}
