import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compileBehavior} from '../web/spice-behavior.mjs';
import {makeSubcircuitBench} from '../web/transistor-subckt.mjs';
test('compiles explicit voltage refs and bounded arithmetic',()=>{
 const b=compileBehavior('I={1m * max(0,V(G,S)-1)}');assert.equal(b.mode,'I');assert.deepEqual(b.refs,['g','s']);assert.match(b.expression,/max/);assert.match(b.expression,/a-b/);
 const reverse=compileBehavior('V=abs(V(S,G))+V(G,S)');assert.match(reverse.expression,/b-a/);
});
test('rejects unsupported syntax without evaluation',()=>{
 for(const a of ['V=eval(V(a,b))','I=V(a,b)/0','V=V(a)','V=V(a,b)+V(b,c)','V=V(a,b);alert(1)','I=I(V1)','V=V(a,b)^2','V=V(a,b)+time','V=V(a,b)+1e999','V=abs(V(a,b),1)'])assert.throws(()=>compileBehavior(a),a);
});
test('behavioral sources use native expression elements, not scripts',()=>{
 const b=makeSubcircuitBench('.SUBCKT X C B E\nQ1 C E E A\nB1 C E V={0.5*V(B,E)*V(B,E)}\n.MODEL A NPN (BF=100)\n.ENDS',{outputPin:'C',controlPin:'B',commonPin:'E',polarity:1});
 assert.match(b.circuit,/<VCVS .*ex=/);assert.doesNotMatch(b.circuit,/V\(B,E\)/);
});
