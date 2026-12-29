import {test} from 'node:test';
import assert from 'node:assert/strict';
import {interpolatedAudio,audioMeans,normalizedPCM} from '../web/native-audio-reference.mjs';
test('audio interpolation scales samples and interpolates toward silence',()=>{
 assert.equal(interpolatedAudio([.5,-.5],8,1/16,4),0);
 assert.equal(interpolatedAudio([.5,-.5],8,3/16,4),-1);
 assert.equal(interpolatedAudio([.5,-.5],8,2/8,4),0);
});
test('sample groups and PCM normalization',()=>{
 assert.deepEqual(audioMeans([{time:.125,voltage:1},{time:.25,voltage:3},{time:.375,voltage:5},{time:.5,voltage:7}],.25,.25),[2,6]);
 const pcm=normalizedPCM(Array.from({length:16},(_,i)=>i%2?1:-1),100);
 assert.equal(pcm[0],0);assert.equal(Object.is(pcm[0],-0),false);assert.equal(pcm[5],8191);assert.equal(pcm[6],-8192);
});
