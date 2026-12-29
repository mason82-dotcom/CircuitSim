import {test} from 'node:test';
import assert from 'node:assert/strict';
import {trimmerParts,makeTrimmerCandidate,makeDynamicTrimmerCandidate} from '../web/vsp-trimmer.mjs';
test('trimmer parts preserve observed law, endpoints, and reversed source bounds',()=>{
 const p={maxCapacitance:100e-9,minCapacitance:10e-9};
 assert.deepEqual(trimmerParts({...p,turnPos:0}),[10e-9,100e-9]);
 assert.deepEqual(trimmerParts({...p,turnPos:1}),[100e-9,10e-9]);
 const a=trimmerParts({...p,turnPos:.3});assert.ok(Math.abs(a[0]-30e-9)<1e-20&&Math.abs(a[1]-70e-9)<1e-20);
 assert.deepEqual(trimmerParts({maxCapacitance:10e-9,minCapacitance:20e-9,turnPos:.3}),[20e-9,20e-9]);
 for(const x of [NaN,-.1,1.1,'0.5'])assert.throws(()=>trimmerParts({...p,turnPos:x}));
});
test('candidate has two explicit branches and never claims pin or runtime equivalence',()=>{
 const a=makeTrimmerCandidate({maxCapacitance:100e-9,minCapacitance:10e-9,turnPos:.5});
 assert.equal(a.sections.length,2);assert.equal(a.sections[0].to,'TRIM_M');assert.equal(a.sections[1].to,'TRIM_M');
 assert.equal(a.sections[0].capacitance,50e-9);assert.equal(a.sections[1].capacitance,50e-9);
 assert.equal((a.xml.match(/<c /g)||[]).length,2);assert.equal((a.xml.match(/te="TRIM_M"/g)||[]).length,2);
 assert.equal(a.adjustableDuringSimulation,false);assert.equal(a.originalPinMappingVerified,false);assert.equal(a.electricalEquivalent,false);
});

test('dynamic opt-in candidate tags exactly two complementary sections and rejects malformed parameters',()=>{
 const p={maxCapacitance:100e-9,minCapacitance:10e-9,turnPos:.25};
 const a=makeDynamicTrimmerCandidate(p,'group-1');
 assert.equal(a.adjustableDuringSimulation,true);assert.equal(a.requiresPatchedEngine,true);assert.equal(a.electricalEquivalent,false);
 assert.equal((a.xml.match(/csTrim="/g)||[]).length,2);
 for(const i of [0,1])assert.ok(a.xml.includes('csTrim="'+['group-1',i,p.maxCapacitance,p.minCapacitance,p.turnPos].join(':')+'"'));
 assert.ok(!makeTrimmerCandidate(p).xml.includes('csTrim'));
 assert.throws(()=>makeDynamicTrimmerCandidate({...p,minCapacitance:1e-6}));
 assert.throws(()=>makeDynamicTrimmerCandidate({...p,maxCapacitance:.01}));
 assert.throws(()=>makeDynamicTrimmerCandidate(p,'bad:group'));
});
