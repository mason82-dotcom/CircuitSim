import {test} from 'node:test';
import assert from 'node:assert/strict';
import {filamentResistance,filamentStep} from '../web/native-lamp-reference.mjs';
test('cold resistance is much smaller than nominal resistance and the upper temperature is bounded',()=>{
 const cold=filamentResistance(300,12,6);
 assert.ok(cold>0&&cold<24/5);
 assert.ok(filamentResistance(2900,12,6)>cold*5);
 assert.equal(filamentResistance(6000,12,6),filamentResistance(5390,12,6));
});
test('thermal balance heats on power and cools toward ambient',()=>{
 const p={power:6,warm:.4,cool:.4};
 assert.equal(filamentStep(300,0,.001,p),300);
 const warm=filamentStep(300,6,.001,p);
 assert.ok(warm>300);
 assert.ok(filamentStep(warm,0,.001,p)<warm);
 assert.ok(Math.abs(filamentStep(1000,0,.001,p)-(1000-.001*700/(1.57e-4*2600)))<1e-10);
});
