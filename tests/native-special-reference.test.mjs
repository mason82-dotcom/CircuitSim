import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tunnelCurrent,tunnelLoadLine,amVoltage,fmVoltage} from '../web/native-special-reference.mjs';
test('tunnel diode load lines satisfy current law and show negative differential resistance',()=>{
 const rows=[-.02,0,.1,.2,.37,.5].map(tunnelLoadLine);
 for(const r of rows)assert.ok(Math.abs(r.current-tunnelCurrent(r.voltage))<1e-12);
 assert.ok(rows[0].current<0&&Math.abs(rows[1].current)<1e-12&&rows[2].current>rows[3].current&&rows[3].current>rows[4].current&&rows[5].current>rows[4].current);
 assert.throws(()=>tunnelLoadLine(5));
});
test('AM envelope null, maximum and FM zero-deviation limit',()=>{
 const a={carrier:1000,signal:40,amplitude:2,deviation:0};
 assert.equal(amVoltage(0,a),0);assert.ok(Math.abs(amVoltage(3/(4*a.signal),a))<1e-12);
 for(const t of [.00025,.0013,.013])assert.ok(Math.abs(fmVoltage(t,a)-2*Math.sin(2*Math.PI*1000*t))<1e-12);
});
