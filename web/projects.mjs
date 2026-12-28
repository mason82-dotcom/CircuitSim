// SPDX-License-Identifier: GPL-2.0-or-later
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
