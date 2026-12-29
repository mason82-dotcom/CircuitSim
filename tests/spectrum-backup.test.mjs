import {test} from 'node:test';import assert from 'node:assert/strict';
import {frequency,spectrum} from '../web/spectrum.mjs';
import {saveProject,exportProjects,restoreBackup,readProjects} from '../web/projects.mjs';
import {readFavorites,toggleFavorite,FAVORITES_KEY} from '../web/gallery-favorites.mjs';
const signal=(f,d,offset=0)=>{const a=[];let t=0,n=0;while(t<d){a.push({t,v:offset+10*Math.sin(2*Math.PI*f*t)});t+=(n++%2?0.00007:0.00005);}a.push({t:d,v:offset+10*Math.sin(2*Math.PI*f*d)});return a;};
test('frequency with adaptive steps and DC offset',()=>{const r=frequency(signal(50,.1,3));assert.ok(r);assert.ok(Math.abs(r.hz-50)<.02);assert.ok(Math.abs(r.period-.02)<1e-5);});
test('frequency rejects DC, insufficient cycles and invalid timestamps',()=>{assert.equal(frequency([{t:0,v:1},{t:1,v:1},{t:2,v:1}]),null);assert.equal(frequency(signal(50,.015)),null);assert.equal(frequency([{t:0,v:1},{t:0,v:2},{t:1,v:0}]),null);});
test('FFT sine peak and amplitude, DC offset removed',()=>{const s=spectrum(signal(50,.1,4));assert.equal(s.peak.hz,50);assert.ok(Math.abs(s.peak.peakV-10)<.02);assert.equal(s.resolution,10);});
test('FFT rejects undersampled input and DC has no peak',()=>{assert.equal(spectrum([{t:0,v:1},{t:.5,v:2},{t:1,v:3}]),null);const a=Array.from({length:101},(_,i)=>({t:i/100,v:4}));assert.equal(spectrum(a).peak,null);});
const storage=()=>{let value=null;return {getItem:()=>value,setItem:(_,v)=>{value=v;}};};
test('backup merge roundtrip and conflict is atomic',()=>{const a=storage(),b=storage();saveProject(a,'A','circuit A');saveProject(b,'B','circuit B');const text=exportProjects(a);assert.deepEqual(restoreBackup(b,text),{projects:1,favorites:0});assert.deepEqual(readProjects(b).map(x=>x.name),['B','A']);const before=exportProjects(b);assert.throws(()=>restoreBackup(b,text));assert.equal(exportProjects(b),before);});
test('backup rejects unsupported version and duplicate entries',()=>{const a=storage();saveProject(a,'A','circuit A');const d=JSON.parse(exportProjects(a)),b=storage();assert.throws(()=>restoreBackup(b,JSON.stringify({...d,version:2})));assert.throws(()=>restoreBackup(b,JSON.stringify({...d,projects:[...d.projects,...d.projects]})));assert.deepEqual(readProjects(b),[]);});
const mapStorage=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
test('backup above 2 MiB total and up to 30 projects can be exported and restored',()=>{const a=mapStorage(),b=mapStorage();for(let i=0;i<30;i++)saveProject(a,'P'+i,'x'.repeat(160000));const text=exportProjects(a);assert.ok(text.length>4*1024*1024);assert.deepEqual(restoreBackup(b,text),{projects:30,favorites:0});assert.deepEqual(readProjects(b),readProjects(a));});
test('backup merges gallery favorites and accepts older files without them',()=>{
 const a=mapStorage(),b=mapStorage();saveProject(a,'A','circuit A');toggleFavorite(a,'x.txt');toggleFavorite(a,'y.txt');toggleFavorite(b,'x.txt');
 const text=exportProjects(a);assert.deepEqual(restoreBackup(b,text),{projects:1,favorites:1});assert.deepEqual([...readFavorites(b)],['x.txt','y.txt']);
 const old=JSON.parse(text);delete old.favorites;const c=mapStorage();assert.deepEqual(restoreBackup(c,JSON.stringify(old)),{projects:1,favorites:0});
 assert.throws(()=>restoreBackup(mapStorage(),JSON.stringify({...old,favorites:[1]})),/Favoriten/);
});
test('failed favorite write leaves projects unchanged',()=>{
 const a=mapStorage(),b=mapStorage();saveProject(a,'A','circuit A');toggleFavorite(a,'x.txt');saveProject(b,'B','circuit B');
 const set=b.setItem;b.setItem=(k,v)=>{if(k===FAVORITES_KEY)throw Error('quota');set(k,v);};
 assert.throws(()=>restoreBackup(b,exportProjects(a)),/quota/);assert.deepEqual(readProjects(b).map(p=>p.name),['B']);
});
