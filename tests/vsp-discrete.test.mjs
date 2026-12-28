import {test} from 'node:test';import assert from 'node:assert/strict';
import {convertProject} from '../web/vsp-convert.mjs';
import {bjtPorts,convertDiscreteRegulator} from '../web/vsp-discrete.mjs';
import {resolveNamedNets} from '../web/vsp-named-nets.mjs';
import {discreteFixture} from './fixtures/vsp-discrete-synthetic.mjs';
test('BJT orientation and mirrored port mapping',()=>{
 assert.deepEqual(bjtPorts({name:'NTransistor',x:0,y:50,x2:50,y2:50,height:25,beta:80}),[[0,50],[50,25],[50,75]]);
 assert.deepEqual(bjtPorts({name:'PTransistor',x:100,y:50,x2:50,y2:50,height:25,beta:40,is_flipped:true}),[[100,50],[50,75],[50,25]]);
 assert.throws(()=>bjtPorts({name:'NTransistor',x:100,y:50,x2:50,y2:50,height:25,beta:80}));
});
test('discrete two-transistor candidate with B-C tie and named terminals',()=>{
 const x=convertProject(JSON.stringify(discreteFixture()));
 assert.equal(x.adapter,'discrete-regulator');assert.equal(x.netCount,4);assert.equal(x.elementCount,7);
 assert.match(x.circuit,/\nt .* 0 -1 0 0 40 default/);
 assert.match(x.circuit,/\nt .* 0 1 0 0 90 default/);
 assert.equal(x.modelDetails.maxTimeStep,2.5e-6);assert.match(x.circuit,/^\$ 1 0\.0000025 /);
 assert.equal(x.modelDetails.sourceBjtCount,2);assert.equal(x.modelDetails.sourceBjtModelVerified,false);
 const f=discreteFixture(),c=JSON.parse(f.content);c.elements.find(e=>e.name==='NamedNode'&&e.nameText==='out').nameText='gnd';f.content=JSON.stringify(c);assert.throws(()=>convertDiscreteRegulator(JSON.stringify(f)));
});
test('explicit crossing policy leaves interior intersections unconnected',()=>{
 const e=[{name:'Wire',x:0,y:50,x2:100,y2:50},{name:'Wire',x:50,y:0,x2:50,y2:100},...Array.from({length:4},()=>({name:'Resistor'}))];
 const p=[[],[],[[0,50]],[[100,50]],[[50,0]],[[50,100]]];
 assert.throws(()=>resolveNamedNets(e,p));
 const g=resolveNamedNets(e,p,{explicitCrossings:true});assert.equal(g.nets.length,2);assert.equal(g.geometryEvidence.unconnectedCrossings,1);
 // A T contact to a separate network is not an allowed crossing.
 const f=[...e,{name:'Wire',x:25,y:50,x2:25,y2:0},{name:'Resistor'}],q=[...p,[],[[25,0]]];
 assert.throws(()=>resolveNamedNets(f,q,{explicitCrossings:true}),/innenpunkt/i);
});
test('same-net overlap allowed only when already explicitly connected',()=>{
 const e=[{name:'Wire',x:0,y:0,x2:100,y2:0},{name:'Wire',x:0,y:0,x2:50,y2:0},{name:'Resistor'},{name:'Resistor'}],p=[[],[],[[50,0]],[[100,0]]];
 assert.throws(()=>resolveNamedNets(e,p));
 const g=resolveNamedNets(e,p,{explicitCrossings:true});assert.equal(g.nets.length,1);assert.equal(g.geometryEvidence.sameNetInteriorTouches,1);assert.equal(g.geometryEvidence.sameNetOverlaps,1);
});
