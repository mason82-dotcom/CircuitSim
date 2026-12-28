import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spiceNumber,parseSpiceModel,readLibrary,saveLibraryEntry,deleteLibraryEntry,exportLibrary,importLibrary} from '../web/transistor-library.mjs';
test('SPICE engineering suffixes and BJT continuations',()=>{
 assert.equal(spiceNumber('2M'),.002);assert.equal(spiceNumber('2MEG'),2e6);assert.equal(spiceNumber('1.5p'),1.5e-12);
 const b=parseSpiceModel('* comment\n.MODEL testN NPN (BF=150 IS=2e-14\n+ VAF=80 CJE=4p TF=1n)');
 assert.equal(b.id,'npn');assert.equal(b.parameters.BF,150);assert.equal(b.parameters.CJE,4e-12);
});
test('P MOS and JFET thresholds and beta conventions',()=>{
 const p=parseSpiceModel('.model testP PMOS (VTO=-2 KP=2m LAMBDA=.01 LEVEL=1)',{aspectRatio:4});
 assert.equal(p.id,'pmos');assert.equal(p.parameters.VT,2);assert.equal(p.parameters.BETA,.008);
 const j=parseSpiceModel('.model testJ PJF (VTO=4 BETA=1m)');
 assert.equal(j.id,'pjfet');assert.equal(j.parameters.VT,-4);assert.equal(j.parameters.BETA,.002);
 assert.equal(parseSpiceModel('.model testD NMOS (VTO=-2 KP=1m)').id,'nmosd');
});
test('unknown or unrepresentable parameters never silently dropped',()=>{
 for(const s of ['.model bad NPN (RBM=10)','.model bad NMOS (VTO=1 KP=1m LEVEL=3)','.model bad NPN (BF=10 BF=20)','.model bad NPN (BF=2bad)','.subckt bad a b c','.model bad NMOS (KP=1m)','.model bad PJF (VTO=-4 BETA=1m)'])assert.throws(()=>parseSpiceModel(s));
});
test('local library validates and rejects collisions by default',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 const m=parseSpiceModel('.model test NPN (BF=150)');
 assert.equal(readLibrary(storage).length,0);saveLibraryEntry(storage,m);
 assert.equal(readLibrary(storage)[0].parameters.BF,150);
 assert.throws(()=>saveLibraryEntry(storage,{...m,name:'TEST'}));
 saveLibraryEntry(storage,{...m,parameters:{BF:200}},{overwrite:true});
 assert.equal(readLibrary(storage)[0].parameters.BF,200);
 assert.equal(deleteLibraryEntry(storage,'test').length,0);
});

test('fixed ohmic series resistances are retained in model import',()=>{
 const b=parseSpiceModel('.model test NPN (RB=10 RC=2 RE=.5)');
 assert.equal(b.parameters.RB,10);assert.equal(b.parameters.RC,2);assert.equal(b.parameters.RE,.5);
 const m=parseSpiceModel('.model fet NMOS (VTO=2 KP=2m RD=1 RS=.1)');
 assert.equal(m.parameters.RD,1);assert.equal(m.parameters.RS,.1);
});
test('library backup is validated atomically; conflicts do not modify storage',()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 const m=parseSpiceModel('.model test NPN (BF=150 RB=12)');
 saveLibraryEntry(storage,m);const backup=exportLibrary(storage);
 assert.throws(()=>importLibrary(storage,backup));assert.equal(exportLibrary(storage),backup);
 assert.equal(importLibrary(storage,backup,{overwrite:true}).length,1);
 assert.throws(()=>importLibrary(storage,JSON.stringify({format:'circuitsim-transistor-library',version:1,models:[m,{...m,name:'bad',parameters:{BF:0}}]})));
 assert.equal(exportLibrary(storage),backup);
 const otherMap=new Map(),other={getItem:k=>otherMap.get(k),setItem:(k,v)=>otherMap.set(k,v)};
 assert.equal(importLibrary(other,backup)[0].parameters.RB,12);
});
