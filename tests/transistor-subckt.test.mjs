import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseSubcircuit,makeSubcircuitBench} from '../web/transistor-subckt.mjs';
const card=`* synthetic Darlington, not vendor data
.SUBCKT DEMO C B E
Q1 C B MID A
Q2 C MID E B
R1 MID E 100k
.MODEL A NPN (BF=100 RB=10)
.MODEL B NPN (BF=150 RC=2)
.ENDS DEMO`;
const opts={outputPin:'C',controlPin:'B',commonPin:'E',polarity:1};
test('flat macro preserves two models, series resistors and named nodes',()=>{
 const s=parseSubcircuit(card);assert.equal(s.elements.length,3);assert.equal(s.models.length,2);
 const b=makeSubcircuitBench(card,opts);assert.match(b.circuit,/nm="cs_sub_0"/);assert.match(b.circuit,/nm="cs_sub_1"/);
 assert.equal((b.circuit.match(/<t /g)||[]).length,2);assert.equal((b.circuit.match(/<r /g)||[]).length,5);
 assert.throws(()=>makeSubcircuitBench(card,{...opts,controlPin:'C'}));
});
test('unsupported macros and body effect fail closed',()=>{
 for(const s of [card.replace('R1 MID E 100k','E1 MID E C B 2'),card.replace('R1 MID E 100k','X1 MID E UNKNOWN'),card.replace('Q1 C B MID A','Q1 C B MID MISSING'),card.replace('R1 MID E 100k','R1 X Y 100k'),card.replace('.ENDS DEMO','.ENDS OTHER'),'.SUBCKT M D G S\nM1 D G S D A\n.MODEL A NMOS (VTO=2 KP=1m)\n.ENDS'])assert.throws(()=>parseSubcircuit(s));
});
test('same-source bulk MOS macro and physical pin mapping accepted',()=>{
 const b=makeSubcircuitBench('.SUBCKT M D G S\nM1 D G S S A\n.MODEL A NMOS (VTO=2 KP=1m)\n.ENDS',{outputPin:'D',controlPin:'G',commonPin:'S',polarity:1});
 assert.match(b.circuit,/<f /);assert.equal(b.modelCount,1);
});
