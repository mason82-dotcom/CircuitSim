import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readMeasurements,toCSV} from '../web/measurements.mjs';
const mock=(posts,v,i)=>({getType:()=> 'ResistorElm',getPostCount:()=>posts,getVoltageDiff:()=>v,getCurrent:()=>i});
test('two terminal signed SI values',()=>{assert.deepEqual(readMeasurements({getTime:()=>.1,getElements:()=>[mock(2,5,-.002)]}),[{time:.1,index:1,type:'ResistorElm',posts:2,voltage:5,current:-.002}]);});
test('multi-terminal quantities not guessed',()=>{const [r]=readMeasurements({getTime:()=>0,getElements:()=>[mock(3,5,1)]});assert.equal(r.voltage,null);assert.equal(r.current,null);});
test('non-finite and throwing methods are unavailable',()=>{const el=mock(2,NaN,0);el.getCurrent=()=>{throw Error('not supported')};const [r]=readMeasurements({getTime:()=>0,getElements:()=>[el]});assert.equal(r.voltage,null);assert.equal(r.current,null);});
test('CSV escaping and signed number preservation',()=>{const text=toCSV([{time:0,index:1,type:'=x,"y"',posts:2,voltage:null,current:-.01}]);assert.equal(text,'time_s,element_index,type,posts,voltage_V,current_A\r\n0,1,"\'=x,""y""",2,,-0.01\r\n');});
