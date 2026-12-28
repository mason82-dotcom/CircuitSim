import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fmPreflight} from '../web/vsp-fm-preflight.mjs';
test('FM time step uses maximum instantaneous carrier frequency',()=>{
 const x=fmPreflight([{name:'FMSource',carrier_freq:200000,signal_freq:2000,max_voltage:3,deviation:10000}]);
 assert.equal(x.sources[0].peakFrequencyHz,210000);
 assert.equal(x.sources[0].recommendedMaxStepS,1/(32*210000));
 assert.equal(x.conversionReady,false);
});
test('reversed trimmer bounds are preserved, not silently sorted',()=>{
 const x=fmPreflight([{name:'TrimmerCapacitor',minCapacitance:1e-6,maxCapacitance:1e-9,turnPos:.3}]);
 assert.equal(x.trimmers[0].reversedBounds,true);assert.equal(x.trimmers[0].lawVerified,false);
 assert.equal(x.trimmers[0].minCapacitance,1e-6);assert.equal(x.trimmers[0].staticLawVerified,true);assert.deepEqual(x.trimmers[0].candidatePartsF,[1e-6,1e-6]);
});
test('invalid FM deviation rejected in preflight; unrelated circuits unchanged',()=>{
 assert.equal(fmPreflight([{name:'FMSource',carrier_freq:100,signal_freq:10,max_voltage:1,deviation:100}]).sources[0].valid,false);
 assert.equal(fmPreflight([{name:'Resistor'}]),null);
});
