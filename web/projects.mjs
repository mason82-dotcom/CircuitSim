// SPDX-License-Identifier: GPL-2.0-or-later
import {readFavorites,writeFavorites} from './gallery-favorites.mjs';
const KEY='circuitsim.projects.v1';
export function readProjects(storage){
  const raw=storage.getItem(KEY);if(raw===null)return [];
  const a=JSON.parse(raw);
  if(!Array.isArray(a)||a.some(p=>!p||typeof p.name!=='string'||typeof p.circuit!=='string'||typeof p.saved!=='string'))throw Error('Projektablage beschädigt');
  return a;
}
export function saveProject(storage,name,circuit,overwrite=false){
  name=name.trim();if(!name||name.length>80)throw Error('Projektname: 1–80 Zeichen');
  if(typeof circuit!=='string'||!circuit.trim()||new TextEncoder().encode(circuit).length>2*1024*1024)throw Error('Schaltung leer oder größer als 2 MiB');
  const a=readProjects(storage),idx=a.findIndex(p=>p.name===name);
  if(idx>=0&&!overwrite)throw Error('Projekt existiert bereits');
  if(idx<0&&a.length>=30)throw Error('Maximal 30 Projekte');
  const p={name,circuit,saved:new Date().toISOString()};
  if(idx<0)a.push(p);else a[idx]=p;
  storage.setItem(KEY,JSON.stringify(a));return p;
}
export function deleteProject(storage,name){const a=readProjects(storage);if(!a.some(p=>p.name===name))throw Error('Projekt fehlt');storage.setItem(KEY,JSON.stringify(a.filter(p=>p.name!==name)));}

// Browser storage holds at most about 10 MB, so a full store always fits.
export const MAX_BACKUP=32*1024*1024;
function checkedBackup(text){
  if(typeof text!=='string'||new TextEncoder().encode(text).length>MAX_BACKUP)throw Error('Backup größer als 32 MiB');
  const data=JSON.parse(text);
  if(data?.format!=='circuitsim-projects'||data.version!==1||!Array.isArray(data.projects)||data.projects.length>30)throw Error('Unbekanntes Backupformat');
  const names=new Set();
  const favorites=data.favorites??[];
  if(!Array.isArray(favorites)||favorites.length>2000||favorites.some(x=>typeof x!=='string'||!x||x.length>160))throw Error('Ungültige Favoriten im Backup');
  const projects=data.projects.map(p=>{
    if(!p||typeof p.name!=='string'||p.name!==p.name.trim()||!p.name||p.name.length>80||names.has(p.name)||typeof p.circuit!=='string'||!p.circuit.trim()||new TextEncoder().encode(p.circuit).length>2*1024*1024||typeof p.saved!=='string'||!Number.isFinite(Date.parse(p.saved)))throw Error('Ungültiger oder doppelter Projekteintrag');
    names.add(p.name);return {name:p.name,circuit:p.circuit,saved:p.saved};
  });
  return {projects,favorites};
}
export function exportProjects(storage){
  const text=JSON.stringify({format:'circuitsim-projects',version:1,projects:readProjects(storage),favorites:[...readFavorites(storage)]});
  checkedBackup(text);return text;
}
// Returns the number of added projects and favorites.
export function restoreBackup(storage,text){
  const {projects:incoming,favorites}=checkedBackup(text),current=readProjects(storage),marked=readFavorites(storage);
  // Merge only: no silent overwrite, no partial write.
  const names=new Set(current.map(p=>p.name));
  if(incoming.some(p=>names.has(p.name)))throw Error('Namenskonflikt: vorhandene Projekte bleiben unverändert');
  if(current.length+incoming.length>30)throw Error('Maximal 30 Projekte');
  const added=[...new Set(favorites)].filter(x=>!marked.has(x));
  if(marked.size+added.length>2000)throw Error('Favoritenlimit erreicht');
  if(incoming.length)storage.setItem(KEY,JSON.stringify([...current,...incoming]));
  if(added.length){
    try{writeFavorites(storage,[...marked,...added]);}
    catch(e){if(incoming.length)storage.setItem(KEY,JSON.stringify(current));throw e;}
  }
  return {projects:incoming.length,favorites:added.length};
}
