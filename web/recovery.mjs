// SPDX-License-Identifier: GPL-2.0-or-later
// Automatic local safety copy of the edited circuit. Two slots: the running
// session writes CURRENT; on start it moves to PREVIOUS and is offered there,
// so a new session never silently overwrites the copy still on offer.
const CURRENT='circuitsim.autosave.v1',PREVIOUS='circuitsim.autosave.previous.v1';
const MAX=2*1024*1024;
function parse(raw){
 if(raw===null)return null;
 try{
  const a=JSON.parse(raw);
  if(a&&typeof a.circuit==='string'&&a.circuit.trim()&&typeof a.saved==='string'&&Number.isFinite(Date.parse(a.saved)))return {circuit:a.circuit,saved:a.saved};
 }catch{/* damaged entry is treated as absent */}
 return null;
}
// Called once per page start. Returns the copy to offer, or null.
export function beginSession(storage){
 const raw=storage.getItem(CURRENT);
 if(parse(raw)){
  // Remove first: near the storage quota two copies may not fit.
  storage.removeItem(CURRENT);
  try{storage.setItem(PREVIOUS,raw);}catch(e){storage.setItem(CURRENT,raw);throw e;}
 }else if(raw!==null)storage.removeItem(CURRENT);
 return parse(storage.getItem(PREVIOUS));
}
export function writeAutosave(storage,circuit,now=new Date()){
 if(typeof circuit!=='string'||!circuit.trim())return false;
 if(new TextEncoder().encode(circuit).length>MAX)throw Error('Schaltung größer als 2 MiB');
 if(parse(storage.getItem(CURRENT))?.circuit===circuit)return false;
 storage.setItem(CURRENT,JSON.stringify({circuit,saved:now.toISOString()}));return true;
}
export function discardPrevious(storage){storage.removeItem(PREVIOUS);}

export function setupRecovery({getSim,replaceCircuit,report,storage=localStorage,interval=5000}){
 const $=id=>document.getElementById(id);
 let edited=false,failed=false,offer=null;
 try{offer=beginSession(storage);}catch(e){report(e);}
 const show=()=>{
  $('recovery').hidden=!offer;
  if(offer)$('recovery-text').textContent='Nicht gesicherte Schaltung vom '+new Date(offer.saved).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'})+' gefunden.';
 };
 function save(){
  try{
   const sim=getSim();if(!sim)return false;
   const s=sim.csRecoverySnapshot();
   // Untouched start circuits are not worth offering after a restart.
   if(s.changed)edited=true;
   if(!edited)return false;
   writeAutosave(storage,s.circuit);
   if(failed){failed=false;$('recovery-status').textContent='';}
   return true;
  }catch(e){
   if(!failed)$('recovery-status').textContent='Automatische Sicherung nicht möglich: '+(e?.message||e)+'. Schaltung bitte exportieren.';
   failed=true;return false;
  }
 }
 $('recovery-restore').onclick=async()=>{
  if(!offer||!getSim())return;
  save();
  if(edited&&!confirm('Aktuelle Schaltung durch die gesicherte ersetzen?'))return;
  const a=offer;$('recovery-restore').disabled=true;
  try{
   await replaceCircuit(a.circuit);
   edited=true;const stored=save();
   // Keep the offered copy until the restored circuit is stored again.
   if(stored){discardPrevious(storage);offer=null;show();}
  }catch(e){report(e);}
  finally{$('recovery-restore').disabled=false;}
 };
 $('recovery-discard').onclick=()=>{
  if(!confirm('Gesicherte Schaltung dauerhaft verwerfen?'))return;
  discardPrevious(storage);offer=null;show();
 };
 setInterval(save,interval);
 // Mobile systems may end the page without any further event.
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')save();});
 window.addEventListener('pagehide',save);
 show();
 return {touch:()=>{edited=true;}};
}
