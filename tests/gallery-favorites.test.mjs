import {test} from 'node:test';import assert from 'node:assert/strict';import {readFavorites,toggleFavorite,FAVORITES_KEY} from '../web/gallery-favorites.mjs';
function storage(){const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};}
test('gallery favorites persist and toggle by stable id',()=>{const s=storage();assert.equal(readFavorites(s).size,0);toggleFavorite(s,'bandpass.txt');assert.ok(readFavorites(s).has('bandpass.txt'));toggleFavorite(s,'bandpass.txt');assert.equal(readFavorites(s).size,0);});
test('malformed favorite storage and invalid IDs',()=>{const s=storage();s.setItem(FAVORITES_KEY,'{broken');assert.equal(readFavorites(s).size,0);assert.throws(()=>toggleFavorite(s,''));assert.throws(()=>toggleFavorite(s,'a'.repeat(161)));});
