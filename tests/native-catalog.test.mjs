import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogCoverage,filterComponents} from '../web/native-catalog.mjs';
test('native inventory keeps internal classes separate from placeable menu commands',()=>{
 const components=[{id:'ResistorElm',label:'Widerstand',category:'Passiv',keywords:'resistor'},{id:'CapacitorElm',label:'Kondensator',category:'Passiv',keywords:'capacitor'}];
 const c=catalogCoverage({registered:['ResistorElm','CapacitorElm','InternalElm'],components});
 assert.deepEqual(c,{registered:3,placeable:2,missing:[],internal:['InternalElm']});
 assert.equal(filterComponents(components,'resistor','Passiv')[0].id,'ResistorElm');
 assert.equal(filterComponents(components,'Widerstand').length,1);
 assert.equal(filterComponents(components,'widerstand capacitor').length,0);
});
