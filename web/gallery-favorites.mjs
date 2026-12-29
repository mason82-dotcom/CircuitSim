// SPDX-License-Identifier: GPL-2.0-or-later
export const FAVORITES_KEY='circuitsim.gallery.favorites.v1';
export function readFavorites(storage){
 try{const a=JSON.parse(storage.getItem(FAVORITES_KEY)||'[]');return new Set(Array.isArray(a)?a.filter(x=>typeof x==='string'&&x.length<=160).slice(0,2000):[]);}
 catch{return new Set();}
}
export function writeFavorites(storage,ids){storage.setItem(FAVORITES_KEY,JSON.stringify([...ids]));}
export function toggleFavorite(storage,id){
 if(typeof id!=='string'||!id||id.length>160)throw Error('Ungültige Schaltungs-ID');
 const set=readFavorites(storage);if(set.has(id))set.delete(id);else {if(set.size>=2000)throw Error('Favoritenlimit erreicht');set.add(id);}
 writeFavorites(storage,set);return set;
}
