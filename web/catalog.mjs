// SPDX-License-Identifier: GPL-2.0-or-later
import {readFavorites,toggleFavorite} from './gallery-favorites.mjs';
export function setupCatalog({getSim,replaceCircuit,report}){
 const $=id=>document.getElementById(id);
 let items=[],selected=null,loading=false,visible=[],limit=12;
 let favorites=readFavorites(localStorage);
 const svgNS='http://www.w3.org/2000/svg';
 const normalize=s=>String(s).normalize('NFKD').replace(/\p{Diacritic}/gu,'').toLowerCase();
 function refresh(){
   const query=normalize($('catalog-query').value).trim().split(/\s+/).filter(Boolean);
   const group=$('catalog-category').value,mode=$('catalog-source').value;
   const categories=x=>[x.category,...x.menuEntries.map(m=>m.category)].map(a=>a.join(' / '));
   visible=items.filter(x=>{
     if(mode==='favorites'&&!favorites.has(x.id))return false;
     if(mode==='voltsim'&&!x.voltSimAnalogues.length)return false;
     if(mode==='local'&&x.source!=='CircuitSim')return false;
     if(mode==='upstream'&&(x.source!=='CircuitJS1'||!x.listed))return false;
     if(mode==='technical'&&x.listed)return false;
     if(group&&!categories(x).includes(group))return false;
     const hay=normalize([x.id,x.title,x.titleDE,x.descriptionDE,x.expectedDE,x.source,...(x.categoryDE||[]),...categories(x),...x.menuEntries.flatMap(m=>[m.title,m.titleDE,...(m.categoryDE||[])]),...x.voltSimAnalogues].join(' '));
     return query.every(q=>hay.includes(q));
   });
   const list=$('catalog-list');
   list.replaceChildren(...visible.map(x=>new Option((x.titleDE||x.title)+' · '+x.id,x.id)));
   selected=visible.find(x=>x.id===selected?.id)||visible[0]||null;
   if(selected)list.value=selected.id;
   $('catalog-count').textContent=visible.length+' von '+items.length+' Schaltungen';
   renderCards();
   details();
 }
 function preview(x){
   const svg=document.createElementNS(svgNS,'svg');svg.setAttribute('viewBox','0 0 240 120');svg.setAttribute('aria-hidden','true');svg.classList.add('gallery-preview');
   const p=x.preview;
   if(p?.count){
     for(const [d,color,width] of [[p.wires,'#829bab','1.2'],[p.parts,'#4ce0c4','1.8']]){
       const path=document.createElementNS(svgNS,'path');path.setAttribute('d',d);path.setAttribute('stroke',color);path.setAttribute('stroke-width',width);path.setAttribute('fill','none');path.setAttribute('stroke-linecap','round');svg.append(path);
     }
   }else{
     const t=document.createElementNS(svgNS,'text');t.setAttribute('x','120');t.setAttribute('y','64');t.setAttribute('text-anchor','middle');t.setAttribute('fill','#a7bacb');t.setAttribute('font-size','12');t.textContent='Keine Layoutvorschau';svg.append(t);
   }
   return svg;
 }
 function renderCards(){
   const cards=$('gallery-cards');cards.hidden=$('gallery-view').value==='list';$('catalog-list-wrap').hidden=!cards.hidden;
   $('gallery-more').hidden=cards.hidden||visible.length<=limit;
   if(cards.hidden){cards.replaceChildren();return;}
   cards.replaceChildren(...visible.slice(0,limit).map(x=>{
     const card=document.createElement('article');card.className='gallery-card';card.dataset.id=x.id;
     const title=document.createElement('strong');title.textContent=x.titleDE||x.voltSimAnalogues[0]||x.title;
     const sub=document.createElement('small');sub.textContent=(x.categoryDE||x.category).join(' / ')+' · '+x.source;
     const note=document.createElement('small');note.textContent=x.voltSimAnalogues.length?'VoltSim-Funktionsanalogie':(x.preview?.truncated?'Gekürzte Schaltungsvorschau':'Schaltungsvorschau (vereinfacht)');
     const bar=document.createElement('div');bar.className='toolrow';
     const open=document.createElement('button');open.className='gallery-open';open.textContent='Öffnen';open.disabled=loading||!getSim();open.onclick=()=>load(x);
     const fav=document.createElement('button');fav.className='gallery-fav';fav.textContent=favorites.has(x.id)?'★':'☆';fav.setAttribute('aria-label','Favorit: '+title.textContent);fav.setAttribute('aria-pressed',String(favorites.has(x.id)));
     fav.onclick=()=>{try{favorites=toggleFavorite(localStorage,x.id);refresh();}catch(e){report(e);}};
     const info=document.createElement('details');const summary=document.createElement('summary');summary.textContent='Technische Daten';
     const desc=document.createElement('p');desc.textContent=x.descriptionDE||x.title;
     info.append(summary,desc);
     if(x.expectedDE){const p=document.createElement('p');p.textContent='Theoretischer Sollwert: '+x.expectedDE;info.append(p);}
     if(x.recordInventory?.length){const p=document.createElement('small');p.textContent=x.inventoryScope+': '+x.recordInventory.map(v=>v.label+' × '+v.count).join(', ');info.append(p);}
     bar.append(open,fav);card.append(preview(x),title,sub,note,info,bar);return card;
   }));
 }
 function details(){
   const x=selected;
   $('catalog-info').textContent=x?[x.source,(x.categoryDE||x.category).join(' / '),x.format,x.bytes+' Bytes',x.descriptionDE,x.expectedDE?'Theoretischer Sollwert: '+x.expectedDE:'',x.voltSimAnalogues.length?'VoltSim-Funktionsanalogie: '+x.voltSimAnalogues.join(', '):'',!x.listed?'Technisches Beispiel, ggf. externe Schnittstelle erforderlich':''].filter(Boolean).join(' · '):'Keine Treffer';
   $('catalog-open').disabled=!x||loading||!getSim();
   for(const b of document.querySelectorAll('.gallery-open'))b.disabled=loading||!getSim();
 }
 const reset=()=>{limit=12;refresh();};
 window.addEventListener('circuitsim:favorites',()=>{favorites=readFavorites(localStorage);refresh();});
 $('catalog-query').oninput=reset;
 $('catalog-category').onchange=reset;
 $('catalog-source').onchange=()=>{$('catalog-category').value='';reset();};
 $('gallery-view').onchange=reset;
 $('gallery-more').onclick=()=>{limit+=12;renderCards();};
 $('catalog-list').onchange=()=>{selected=items.find(x=>x.id===$('catalog-list').value)||null;details();};
 async function load(x){
   if(!x||!getSim()||loading)return;
   selected=x;$('catalog-list').value=x.id;
   if(!confirm('Aktuelle Schaltung durch '+(x.titleDE||x.title)+' ersetzen?'))return;
   loading=true;details();$('catalog-status').textContent='Wird geladen …';
   try{
     if(!/^(circuitjs\/circuits|examples)\/[A-Za-z0-9][A-Za-z0-9_.-]*\.txt$/.test(x.path))throw Error('Ungültiger lokaler Dateipfad');
     const res=await fetch('./'+x.path);if(!res.ok)throw Error('Beispiel nicht verfügbar');
     await replaceCircuit(await res.text());$('catalog-status').textContent='Geladen: '+(x.titleDE||x.title);
   }catch(e){$('catalog-status').textContent='Import fehlgeschlagen';report(e);}
   finally{loading=false;details();}
 }
 $('catalog-open').onclick=()=>load(selected);
 fetch('./example-catalog.json').then(r=>{if(!r.ok)throw Error('Katalog fehlt');return r.json();}).then(data=>{
   if(data.version!==1||!Array.isArray(data.items))throw Error('Unbekannter Katalog');
   items=data.items;
   const labels=new Map();for(const x of items){labels.set(x.category.join(' / '),(x.categoryDE||x.category).join(' / '));for(const m of x.menuEntries){const k=m.category.join(' / ');if(!labels.has(k))labels.set(k,(m.categoryDE||m.category).join(' / '));}}
   $('catalog-category').replaceChildren(new Option('Alle Kategorien',''),...[...labels].sort((a,b)=>a[1].localeCompare(b[1],'de')).map(([k,label])=>new Option(label,k)));
   refresh();$('catalog-status').textContent='Offline-Katalog bereit';
 }).catch(e=>{$('catalog-status').textContent='Katalog nicht verfügbar';report(e);});
 setInterval(details,500);
}
