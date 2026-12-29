import {test} from 'node:test';import assert from 'node:assert/strict';
import {parseSExpression,inspectKiCad,inspectOriginal} from '../web/original-inspect.mjs';
import {detectFormat} from '../web/originals.mjs';
const utf=s=>new TextEncoder().encode(s);
// Independently authored synthetic KiCad fixture, not a VoltSim export.
const fixture='(kicad_sch (version 20250114) (generator "fixture") (lib_symbols (symbol "Device:R" (symbol "R_0_1"))) (symbol (lib_id "Device:R") (at 10 20 90) (unit 1) (property "Reference" "R1") (property "Value" "1k")) (wire (pts (xy 10 20) (xy 30 20))) (junction (at 30 20)) (label "OUT" (at 30 20 0)) (sheet (at 50 50)))';
test('KiCad root, instance inventory and wire geometry',()=>{
 const x=inspectKiCad(fixture);assert.equal(x.symbols.length,1);assert.deepEqual(x.symbols[0],{libId:'Device:R',reference:'R1',value:'1k',position:[10,20],angle:90,unit:1});assert.deepEqual(x.wires,[[[10,20],[30,20]]]);assert.deepEqual(x.junctions,[[30,20]]);assert.equal(x.labels[0].name,'OUT');assert.equal(x.sheets,1);assert.ok(x.warnings.some(x=>x.includes('nicht aufgelöst')));
 assert.equal(detectFormat(utf(fixture)),'KiCad-Schaltplan (Verdacht)');assert.equal(inspectOriginal(utf(fixture)).kind,'kicad');
});
test('quoted values and escaping',()=>{assert.deepEqual(parseSExpression('(x "a\\"b" "c\\\\d" "value (1)")'),['x','a"b','c\\d','value (1)']);});
test('reject malformed or excessive nesting',()=>{for(const t of ['(x','(x))','(x "unterminated)','(x)(y)','x','('.repeat(97)+'x'+')'.repeat(97)])assert.throws(()=>parseSExpression(t));assert.throws(()=>inspectKiCad('(kicad_pcb)'));});
test('generic JSON keys and raw binary stay non-executable',()=>{const j=inspectOriginal(utf('{"parts":[],"version":1}'));assert.deepEqual(j.keys,['parts','version']);assert.equal(inspectOriginal(Uint8Array.of(255,0,1)).kind,'binary');});
