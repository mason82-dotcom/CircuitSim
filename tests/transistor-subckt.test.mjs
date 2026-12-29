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
 for(const s of [card.replace('R1 MID E 100k','B1 MID E V=V(C,B)/0'),card.replace('R1 MID E 100k','X1 MID E UNKNOWN'),card.replace('Q1 C B MID A','Q1 C B MID MISSING'),card.replace('R1 MID E 100k','R1 X Y 100k'),card.replace('.ENDS DEMO','.ENDS OTHER'),'.SUBCKT M D G S\nM1 D G S D A\n.MODEL A NMOS (VTO=2 KP=1m)\n.ENDS'])assert.throws(()=>parseSubcircuit(s));
});
test('same-source bulk MOS macro and physical pin mapping accepted',()=>{
 const b=makeSubcircuitBench('.SUBCKT M D G S\nM1 D G S S A\n.MODEL A NMOS (VTO=2 KP=1m)\n.ENDS',{outputPin:'D',controlPin:'G',commonPin:'S',polarity:1});
 assert.match(b.circuit,/<f /);assert.equal(b.modelCount,1);
});

test('RLC and basic diode model preserved; unsupported diode charge fails closed',()=>{
 const text='.SUBCKT M D G S\nM1 D G S S A\nC1 G S 20p\nL1 D X 1u\nR1 X S 10k\nD1 S D DD\n.MODEL A NMOS (VTO=2 KP=1m)\n.MODEL DD D (IS=1e-14 N=1.2 RS=2)\n.ENDS';
 const b=makeSubcircuitBench(text,{outputPin:'D',controlPin:'G',commonPin:'S',polarity:1});
 assert.match(b.circuit,/<c .* c="2e-11"/);assert.match(b.circuit,/<l .* l="0.000001"/);assert.match(b.circuit,/<dm .* n="1.2"/);assert.match(b.circuit,/<d /);
 assert.throws(()=>parseSubcircuit(text.replace('RS=2','CJO=2p')));
});
test('bounded nested instances isolate internal nets and preserve shared global cards',()=>{
 const text='.SUBCKT TOP C B E\nX1 C B E CELL\nX2 C B E CELL\n.ENDS TOP\n.SUBCKT CELL C B E\nR1 B MID 100\nQ1 C MID E A\n.ENDS CELL\n.MODEL A NPN (BF=100)';
 const b=parseSubcircuit(text);assert.equal(b.hierarchy.definitionCount,2);assert.equal(b.elements.length,4);assert.notEqual(b.elements[0].nodes[1],b.elements[2].nodes[1]);assert.equal(b.elements[0].nodes[1],b.elements[1].nodes[1]);
 assert.throws(()=>parseSubcircuit(text.replace('Q1 C MID E A','X3 C MID E CELL')));
 assert.throws(()=>parseSubcircuit(text.replace('X2 C B E CELL','X2 C B CELL')));
 assert.throws(()=>parseSubcircuit(text.replace('.ENDS CELL\n.MODEL A NPN (BF=100)','.MODEL A NPN (BF=100)\n.ENDS CELL')));
});

test('native E/G sources preserve input/output order and signed gain',()=>{
 const text='.SUBCKT DEMO C B E\nQ1 C B E A\nE1 AUX E B E 2\nR1 AUX E 10k\nG1 C E B E -1m\n.MODEL A NPN (BF=100)\n.ENDS';
 const b=makeSubcircuitBench(text,opts);
 assert.match(b.circuit,/<VCVS .* ex="\(2\)\*\(a-b\)"/);
 assert.match(b.circuit,/<VCCS .* ex="\(0.001\)\*\(a-b\)"/);
});
test('F/H require a unique local zero-voltage sensor, consume it once',()=>{
 const text='.SUBCKT DEMO C B E\nQ1 C B E A\nV1 B MID 0\nR1 MID E 1k\nF1 C E V1 2\n.MODEL A NPN (BF=100)\n.ENDS';
 const b=makeSubcircuitBench(text,opts);
 assert.match(b.circuit,/<CCCS .* ex="\(-2\)\*a"/);assert.doesNotMatch(b.circuit,/<v /);
 assert.match(makeSubcircuitBench(text.replace('F1 C E V1 2','H1 AUX E V1 100\nR2 AUX E 1k'),opts).circuit,/<CCVS .* ex="\(100\)\*a"/);
 assert.throws(()=>parseSubcircuit(text.replace('V1 B MID 0','V1 B MID 1')));
 assert.throws(()=>parseSubcircuit(text.replace('F1 C E V1 2','F1 C E V2 2')));
 assert.throws(()=>parseSubcircuit(text.replace('F1 C E V1 2','F1 C E V1 2\nF2 C E V1 3')));
});
test('hierarchical sensor names are remapped per instance',()=>{
 const text='.SUBCKT TOP C B E\nX1 C B E CELL\nX2 C B E CELL\n.ENDS TOP\n.SUBCKT CELL C B E\nQ1 C B E A\nV1 B MID 0\nR1 MID E 1k\nF1 C E V1 2\n.ENDS CELL\n.MODEL A NPN (BF=100)';
 const b=parseSubcircuit(text),sources=b.elements.filter(e=>e.kind==='f');
 assert.equal(sources.length,2);assert.notEqual(sources[0].sensor,sources[1].sensor);assert.notEqual(sources[0].senseNodes[1],sources[1].senseNodes[1]);
});
