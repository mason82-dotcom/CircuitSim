// SPDX-License-Identifier: GPL-2.0-or-later
export function setupCatalog({getSim,replaceCircuit,report}){
 const $=id=>document.getElementById(id);
 let items=[],selected=null,loading=false;
 const normalize=s=>String(s).normalize('NFKD').replace(/\p{Diacritic}/gu,'').toLowerCase();
 function refresh(){
   const query=normalize($('catalog-query').value).trim().split(/\s+/).filter(Boolean);
   const group=$('catalog-category').value,mode=$('catalog-source').value;
   const categories=x=>[x.category,...x.menuEntries.map(m=>m.category)].map(a=>a.join(' / '));
   const visible=items.filter(x=>{
     if(mode==='voltsim'&&!x.voltSimAnalogues.length)return false;
     if(mode==='local'&&x.source!=='CircuitSim')return false;
     if(mode==='upstream'&&(x.source!=='CircuitJS1'||!x.listed))return false;
     if(mode==='technical'&&x.listed)return false;
     if(group&&!categories(x).includes(group))return false;
     const hay=normalize([x.id,x.title,x.source,...categories(x),...x.menuEntries.map(m=>m.title),...x.voltSimAnalogues].join(' '));
     return query.every(q=>hay.includes(q));
   });
   const list=$('catalog-list');
   list.replaceChildren(...visible.map(x=>new Option(x.title+' · '+x.id,x.id)));
   selected=visible.find(x=>x.id===selected?.id)||visible[0]||null;
   if(selected)list.value=selected.id;
   $('catalog-count').textContent=visible.length+' von '+items.length+' Schaltungen';
   details();
 }
 function details(){
   const x=selected;
   $('catalog-info').textContent=x?[x.source,x.category.join(' / '),x.format,x.bytes+' Bytes',x.voltSimAnalogues.length?'VoltSim-Funktionsanalogie: '+x.voltSimAnalogues.join(', '):'',!x.listed?'Technisches Beispiel, ggf. externe Schnittstelle erforderlich':''].filter(Boolean).join(' · '):'Keine Treffer';
   $('catalog-open').disabled=!x||loading||!getSim();
 }
 $('catalog-query').oninput=refresh;
 $('catalog-category').onchange=refresh;
 $('catalog-source').onchange=refresh;
 $('catalog-list').onchange=()=>{selected=items.find(x=>x.id===$('catalog-list').value)||null;details();};
 $('catalog-open').onclick=async()=>{
   if(!selected||!getSim()||loading)return;
   const x=selected;
   if(!confirm('Aktuelle Schaltung durch '+x.title+' ersetzen?'))return;
   loading=true;details();$('catalog-status').textContent='Wird geladen …';
   try{
     if(!/^(circuitjs\/circuits|examples)\/[A-Za-z0-9][A-Za-z0-9_.-]*\.txt$/.test(x.path))throw Error('Ungültiger lokaler Dateipfad');
     const res=await fetch('./'+x.path);if(!res.ok)throw Error('Beispiel nicht verfügbar');
     await replaceCircuit(await res.text());$('catalog-status').textContent='Geladen: '+x.title;
   }catch(e){$('catalog-status').textContent='Import fehlgeschlagen';report(e);}
   finally{loading=false;details();}
 };
 fetch('./example-catalog.json').then(r=>{if(!r.ok)throw Error('Katalog fehlt');return r.json();}).then(data=>{
   if(data.version!==1||!Array.isArray(data.items))throw Error('Unbekannter Katalog');
   items=data.items;
   const groups=[...new Set(items.flatMap(x=>[x.category,...x.menuEntries.map(m=>m.category)].map(a=>a.join(' / '))))].sort();
   $('catalog-category').replaceChildren(new Option('Alle Kategorien',''),...groups.map(g=>new Option(g,g)));
   refresh();$('catalog-status').textContent='Offline-Katalog bereit';
 }).catch(e=>{$('catalog-status').textContent='Katalog nicht verfügbar';report(e);});
 setInterval(details,500);
}
