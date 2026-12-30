// SPDX-License-Identifier: GPL-2.0-or-later
// Compact layout for phones: bottom tab bar, panel as a sheet, header menu.
// The desktop layout is unchanged; the same query is used in the stylesheet.
export const COMPACT_QUERY='(max-width:850px),(max-height:500px)';
const TITLES={messen:'Messen',bauteile:'Bauteile',beispiele:'Beispiele',projekte:'Projekte',labor:'Labor'};
export function setupMobile(){
 const $=id=>document.getElementById(id),mq=matchMedia(COMPACT_QUERY);
 const buttons=[...document.querySelectorAll('#tabs button')];
 const sections=[...document.querySelectorAll('#panel > [data-tab]')];
 let active=null;
 function menu(open){
  document.body.classList.toggle('menu-open',open);
  $('more-toggle').setAttribute('aria-expanded',String(open));
 }
 function apply(){
  const compact=mq.matches,tab=compact?active:null;
  for(const s of sections)s.classList.toggle('tab-off',compact&&s.dataset.tab!==active);
  for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.tab===tab));
  document.body.classList.toggle('sheet-open',!!tab);
  $('sheet-title').textContent=tab?TITLES[tab]:'';
  if(!compact)menu(false);
 }
 function open(tab,sectionId){
  if(!Object.hasOwn(TITLES,tab))throw Error('Unbekannter Bereich');
  active=tab;menu(false);apply();
  const own=sections.filter(s=>s.dataset.tab===tab&&s.tagName==='DETAILS');
  const target=sectionId?$(sectionId):null;
  if(target)target.open=true;
  else if(own.length&&!own.some(s=>s.open))own[0].open=true;
  if(mq.matches){$('panel').scrollTop=0;if(target&&target!==own[0])target.scrollIntoView({block:'start'});}
 }
 function close(){active=null;apply();}
 for(const b of buttons)b.onclick=()=>{if(active===b.dataset.tab)close();else open(b.dataset.tab);};
 $('sheet-close').onclick=close;
 $('more-toggle').onclick=()=>menu(!document.body.classList.contains('menu-open'));
 // A chosen menu entry closes the menu; the entry itself still runs.
 $('more').addEventListener('click',e=>{if(e.target.closest('button'))menu(false);});
 $('more').addEventListener('change',()=>menu(false));
 document.addEventListener('pointerdown',e=>{if(document.body.classList.contains('menu-open')&&!e.target.closest('#more,#more-toggle'))menu(false);});
 // A tap in the editor frame never reaches this document; the window loses focus instead.
 window.addEventListener('blur',()=>menu(false));
 document.addEventListener('keydown',e=>{
  if(e.key!=='Escape')return;
  if(document.body.classList.contains('menu-open')){menu(false);$('more-toggle').focus();}
  else if(mq.matches&&active)close();
 });
 mq.addEventListener('change',apply);
 apply();
 return {isCompact:()=>mq.matches,active:()=>mq.matches?active:null,open,close};
}
