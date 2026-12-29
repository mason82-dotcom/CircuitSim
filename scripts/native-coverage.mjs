// SPDX-License-Identifier: GPL-2.0-or-later
// Conservative evidence ledger for exact native placement variants.
// A component appearing as a supporting element is not a dedicated test.
import {readFile,mkdir,writeFile,appendFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const spec=(file,id,count,scope,filter=r=>r.id===id,key=null)=>({file,id,count,scope,filter,key});
const direct=(file,entries)=>entries.map(([id,count,scope])=>spec(file,id,count,scope));
const all=()=>true;
const cases=[
 ...direct('native-graphic-instruction.json',[['TextElm',2,'native multiline text, font, color, overbar, zero electrical posts and XML roundtrip'],['BoxElm',2,'native rectangle stroke, rounded corners and fill opacity, zero posts and XML roundtrip'],['LineElm',2,'native line style, thickness and arrowheads, zero posts and XML roundtrip'],['InstructionDisplayElm',2,'four-bit native bus decoding, custom range and expression lookup, strict threshold, real canvas text and XML roundtrip']]),
 ...direct('native-push-and-testpoint.json',[['PushSwitchElm',2,'momentary placement alias, native press/release operations, repeated loaded conduction and XML momentary flag'],['OutputElm',4,'nonloading signed DC output and display scale configuration'],['TestPointElm',3,'nonloading voltage, fixed binary threshold and sinusoidal RMS measurement']]),
 ...direct('native-stop-trigger.json',[['StopTriggerElm',4,'actual simulator stop, upper and lower threshold including equality, initial arming, short-pulse rejection, event counting and delayed stop']]),
 ...direct('native-wattmeter-legacy.json',[['WattmeterElm',4,'original four-terminal wattmeter, DC and reversed sensing polarity, sinusoidal and unequal-duty square-wave power, full-cycle mean and terminal current balance']]),
 ...direct('native-ganged-multiplexer.json',[['GangedMultiplexerElm',4,'shared-select multiplexers with one, two and four lanes, inverted outputs and active-high strobe, independent loaded output checks and model XML']]),
 ...direct('native-lamp-electrothermal.json',[['LampElm',4,'native filament resistance, previous-step power heating and cooling balance, inrush, two lamp ratings and timesteps, warm temperature XML roundtrip']]),
 ...direct('native-subcircuit-hierarchy.json',[['SubcircuitElm',4,'user model with independent loaded instances, flat and nested model definitions, signed DC transfer, KCL and fresh-page XML roundtrip']]),
 ...direct('native-custom-logic.json',[['UserDefinedLogicElm',4,'native CustomLogicElm alias with user model registry, exhaustive two-input truth table, rising and falling edge memory, tri-state loading and model XML roundtrip']]),
 ...direct('native-named-controlled.json',[['ControlledVoltageElm',4,'two-terminal named-node and ammeter expressions, signed linear/quadratic/clamped transfer and measured load current'],['ControlledCurrentElm',4,'two-terminal named-node and ammeter expressions, signed linear/quadratic/clamped transfer and measured load voltage']]),
 ...direct('native-ujt-electrical.json',[['UnijunctionElm',4,'pinned composite UJT at two base biases and two maximum timesteps; emitter cutoff, turn-on, recovery, external KCL and interbase conductance']]),
 ...direct('native-audio-io.json',[['AudioInputElm',4,'decoded mono sample interpolation, amplitude scaling, nonzero start offset and end-of-stream silence'],['AudioOutputElm',4,'sample averaging at two sampling rates, partial and wrapped ring buffer, native PCM WAV header and payload']]),
 ...direct('native-noise-antenna.json',[['NoiseElm',4,'native waveform 6 alias, bounded uniform noise, mean variance and lag-one correlation under resistive load at two timesteps'],['AntennaElm',2,'three synthetic AM carriers and one FM carrier, independent discrete phase integral and loaded output at two timesteps']]),
 ...direct('native-sequence-generator.json',[['SeqGenElm',4,'loaded serial bit stream across 8- and 37-bit words, rising edge, hold, reset, repeat and play-once behavior']]),
 ...direct('native-sweep-electrical.json',[['SweepElm',8,'linear/log frequency sweeps, unidirectional restart and bidirectional reversal, phase-continuous loaded voltage at two fixed timesteps']]),
 ...direct('native-data-io.json',[['DataInputElm',4,'loaded text samples, comments and blanks, signed scaling, repeat and hold at two fixed timesteps'],['DataRecorderElm',4,'chronological native text export with partial and wrapped ring buffer, matched to accepted voltage samples']]),
 ...direct('native-display-electrical.json',[['DecimalDisplayElm',48,'all four-bit words in decimal, hexadecimal and octal, actual native canvas text and terminal voltage'],['SevenSegElm',4,'default seven-segment logic mode with blank, all-on and complementary segment patterns; actual canvas segment fill colors'],['LEDArrayElm',4,'default 8 by 8 matrix, independent addressed pixels, loaded row and column currents and KCL']]),
 ...direct('native-three-phase-motor.json',[['ThreePhaseMotorElm',4,'balanced three-phase excitation in both phase sequences, stator and rotor current reconstruction, discrete flux and mechanical speed/EMF consistency at two timesteps']]),
 ...direct('native-relay-set-reset.json',[['RelayCoilElm',4,'separate set/reset coils, repeated and alternating commands, both polarities, no-power retention and XML reimport'],['RelayContactElm',4,'shared-label complementary NO/NC contact conduction, set/reset idempotence and post-reimport retention']]),
 ...direct('native-relay-coil.json',[['RelayCoilElm',8,'normal, on-delay, off-delay and impulse-latching coils, signed RL current, linked contacts and two time resolutions']]),
 ...direct('native-motor-protection.json',[['MotorProtectionSwitchElm',8,'three-pole I-squared-t trip at two timesteps with independent overloaded poles and normal control'],['RelayContactElm',8,'linked NO and NC auxiliary contacts, independent unlinked control, measured loaded conduction before and after trip']]),
 ...direct('native-custom-transformer.json',[['CustomTransformerElm',8,'three independent loaded windings, signed turns ratios, mutual inductance matrix and trapezoidal/backward Euler flux balance at two steps']]),
 ...direct('native-transmission-line.json',[['TransLineElm',6,'lossless matched-source step propagation, matched and mismatched terminations, signed reflection and two numerical resolutions']]),
 ...direct('native-polar-gyrator-electrical.json',[['PolarCapacitorElm',4,'linear capacitor charge balance with explicit ESR, forward and permitted reverse bias at two timesteps'],['GyratorElm',4,'signed loaded DC two-port transfer, input resistance transformation and power conservation']]),
 ...direct('native-battery-electrical.json',[['BatteryElm',4,'custom SOC/OCV table, bidirectional terminal current, R0 and polarization RC, coulomb counting, SOC XML retention at two timesteps']]),
 ...direct('native-io-electrical.json',[['LogicInputElm',5,'binary and ternary driven positions with configured voltage levels and signed loads'],['LogicOutputElm',6,'binary threshold indication and optional one-megohm input pulldown'],['ExtVoltageElm',3,'named JavaScript source at negative zero and positive voltages under load'],['VarRailElm',4,'imported native slider positions, nonzero minimum and loaded voltage']]),
 ...direct('native-bus-transceiver.json',[['BusTransceiverElm',16,'four-bit separate-pin bidirectional routing, active-low enable, loaded high-Z and independent bit patterns']]),
 ...direct('native-bus-electrical.json',[['BusLogicInputElm',16,'all 16 four-bit input words with distinct loaded outputs and nondefault logic levels'],['BusSplitterElm',16,'all 16 four-bit words, bit order and loaded individual outputs']]),
 ...direct('native-connectivity-electrical.json',[['WireElm',2,'single-bit ideal wire under signed DC load'],['RoutedWireElm',2,'bent route XML retention, signed current and isolated crossing node'],['GroundElm',4,'all four native ground symbols under load, reference voltage and XML retention'],['LabeledNodeElm',3,'same-name net continuity, signed load and different-name isolation']]),
 ...direct('native-state-resonance-electrical.json',[['MemristorElm',2,'lagged explicit drift law, polarity reversal, saturation and XML width'],['CrystalElm',3,'scaled motional RLC and parallel capacitance, complex gain at three frequencies'],['SparkGapElm',10,'bipolar ignition holding and extinction load-line states'],['TimeDelayRelayElm',2,'on/off delays, short pulse and gap rejection and contact/input load']]),
 ...direct('native-signal-timing-electrical.json',[['DelayBufferElm',2,'inertial pulse suppression and 500 us delay at two timesteps'],['PhaseCompElm',13,'rising-edge phase state, loaded high/low/high-Z, simultaneous and threshold input'],['VCOElm',4,'two control voltages at two timesteps, RC charge/discharge and loaded output']]),
 ...direct('native-amplifier-variants.json',[['OpAmpSwapElm',4,'original swapped input placement and finite DC closed-loop gain'],['OpAmpRealElm',6,'741 and LM324-v2 settled follower/noninverting gain and rail current balance'],['NortonAmpElm',3,'unity current mirror with feedback at three input currents'],['OTAElm',6,'two bias currents and three differential inputs, approximate tanh transfer']]),
 ...direct('native-analog-routing-electrical.json',[['AnalogSwitch2Elm',16,'loaded SPDT normal/inverted and pulldown/finite leakage, threshold and repeated selection'],['AnalogMuxElm',12,'four-channel signed analog selection, pulldown/finite leakage and threshold'],['TriStateElm',16,'single-bit output enable, resistive high-Z, optional pulldown and threshold']]),
 ...direct('native-timing-electrical.json',[['SchmittElm',8,'noninverting threshold hysteresis'],['InvertingSchmittElm',8,'inverting threshold hysteresis'],['MonostableElm',2,'non-retriggerable and retriggerable pulse width'],['TimerElm',11,'555 comparator/reset/discharge and astable RC timing at two timesteps']]),
 ...direct('native-reference-ics.json',[['SubcircuitElm:~LM317-v2',3,'original regulator composite at three input supplies'],['SubcircuitElm:~TL431',3,'original shunt reference composite at three currents']]),
 ...direct('native-preset-counters.json',[['Counter2Elm',41,'9316 count wrap enables parallel load and reset'],['Counter193Elm',69,'74193 binary up/down wrap, carry/borrow and asynchronous load/reset'],['Counter74177Elm',26,'default separate-clock ripple, transparent load and clear']]),
 ...direct('native-memory-electrical.json',[['SRAMElm',73,'default 16x4 write/read overwrite and XML state retention'],['ROMElm',20,'default 16x4 read and output disable, XML contents retention']]),
 ...direct('native-digital-functions-electrical.json',[['HalfAdderElm',4,'complete binary truth table'],['FullAdderElm',512,'complete four-bit addition with carry-in/out'],['SevenSegDecoderElm',16,'all hexadecimal digits in default seven-segment mode'],['TFlipFlopElm',11,'default toggle and hold sequence'],['LatchElm',16,'default four-bit rising-edge capture and hold'],['DecadeElm',28,'default ten-stage ring counter reset inhibit wrap and recovery']]),
 ...direct('native-special-electrical.json',[['NDarlingtonElm',3,'original NPN composite cutoff/on/cutoff and KCL'],['PDarlingtonElm',3,'original PNP composite cutoff/on/cutoff and KCL'],['TunnelDiodeElm',6,'static load line including negative differential region'],['AMElm',2,'native amplitude modulation at two timesteps'],['FMElm',2,'native frequency modulation at two timesteps']]),
 ...direct('native-switch-voltage-electrical.json',[['DPDTSwitchElm',2,'two linked poles with distinct supplies'],['MBBSwitchElm',4,'all four static make-before-break positions'],['CrossSwitchElm',2,'straight and crossed contact paths'],...['DCVoltageElm','ACVoltageElm','RailElm','ACRailElm','SquareRailElm','ClockElm'].map(id=>[id,1,'original waveform placement with finite source resistance and loaded mean/RMS'])]),
 ...direct('native-switch-source-protection.json',[['Switch2Elm',3,'SPDT two throws and center-off under load'],['CurrentElm',2,'signed ideal DC current source'],['FuseElm',2,'native low-load hold and i2t trip'],['VaractorElm',2,'reverse-biased native trapezoidal companion law']]),
 ...direct('native-opto-electrical.json',[['OptocouplerElm',18,'DC transfer, three CTR settings and two output reference potentials']]),
 ...direct('native-passive-controls-electrical.json',[['ResistorElm',3,'three DC resistances under load'],['PotElm',3,'three native slider positions with loaded wiper'],['SwitchElm',2,'finite contact resistance and open state']]),
 ...direct('native-logic-electrical.json',[
  ['InverterElm',2,'binary truth table'],...['AndGateElm','NandGateElm','OrGateElm','NorGateElm','XorGateElm','XnorGateElm'].map(id=>[id,4,'two-input truth table'])
 ]),
 ...direct('native-sequential-electrical.json',[
  ['DFlipFlopElm',6,'default rising-edge states'],['JKFlipFlopElm',11,'default falling-edge states'],
  ['CounterElm',36,'four-bit count, wrap and reset'],['SipoShiftElm',20,'eight-bit shift and hold'],['PisoShiftElm',23,'eight-bit parallel load and serial shift']
 ]),
 ...direct('native-mixed-signal-electrical.json',[
  ['ADCElm',20,'four-bit quantization and saturation'],['DACElm',18,'four-bit conversion and reference'],
  ['MultiplexerElm',64,'four-to-one binary selection'],['DeMultiplexerElm',8,'one-to-four binary selection']
 ]),
 ...direct('native-opamp-electrical.json', [['OpAmpElm',6,'DC feedback, finite gain'],['ComparatorElm',2,'open-collector DC states']]),
 ...direct('native-diode-electrical.json',[['DiodeElm',11,'five original built-in static diode cards'],['ZenerElm',3,'default Zener reverse and forward DC load lines'],['LEDElm',3,'default LED static load lines; no optical calibration']]),
 ...direct('native-power-electrical.json', [['SCRElm',6,'DC trigger, hold and commutation'],['TriacElm',12,'same-sign gate quadrants'],['DiacElm',10,'both breakover polarities']]),
 ...direct('native-electromechanical-electrical.json',[['RelayElm',4,'default SPDT pickup/dropout hysteresis'],['DCMotorElm',2,'stationary terminal behavior; no mechanical speed measurement']]),
 ...direct('native-magnetic-electrical.json',[['TransformerElm',2,'linear loaded phasors'],['TappedTransformerElm',1,'symmetric center-tap phasors'],['InductorElm',2,'linear/saturated BE steps']]),
 spec('native-triode-electrical.json','TriodeElm',4,'generic DC load lines',all),
 ...direct('native-sensor-meter-electrical.json',[['ThermistorNTCElm',3,'static NTC points'],['LDRElm',3,'static LDR points'],['ProbeElm',1,'input loading'],['AmmeterElm',1,'DC current path'],['OhmMeterElm',1,'DC test current and load'],['WattmeterTrueElm',2,'DC and AC terminal power']]),
 ...['ProbeElm','AmmeterElm','WattmeterTrueElm'].map(id=>spec('native-meter-display.json',id,3,'native display fields on DC, sine and square',all)),
 spec('native-ccii-electrical.json','CC2Elm',2,'positive current-conveyor gain',r=>r.gain===1),
 spec('native-ccii-electrical.json','CC2NegElm',2,'negative current-conveyor gain',r=>r.gain===-1),
 spec('native-switch-electrical.json','AnalogSwitchElm',2,'switch transitions at two step sizes',all),
 spec('nonlinear-capacitance-native.json','CapacitorElm',4,'opt-in nonlinear charge extension; not every capacitor variant',all),
 ...[['NTransistorElm','npn',3],['PTransistorElm','pnp',3],['NMosfetElm','nmos',3],['PMosfetElm','pmos',3],['NJfetElm','njfet',2],['PJfetElm','pjfet',2]].map(([id,family,count])=>spec('transistor-electrical.json',id,count,'configured native transistor on/off and series-resistance where applicable; not all built-in models',r=>r.family===family,'results')),
 ...[['NTransistorElm','npn'],['PTransistorElm','pnp'],['NMosfetElm','nmos'],['PMosfetElm','pmos'],['NJfetElm','njfet'],['PJfetElm','pjfet']].map(([id,family])=>spec('transistor-curves.json',id,3,'configured transfer curve; not all built-in models',r=>r.id===family)),
 ...[['NMosfetElm','nmos'],['PMosfetElm','pmos']].map(([id,family])=>spec('transistor-charge.json',id,1,'fixed-capacitance gate charge',r=>r.id===family)),
 ...[['VCVSElm',['vcvs','behavior-voltage-square']],['VCCSElm',['vccs','vccs-negative','behavior-current-clamped','behavior-current-negative']],['CCCSElm',['cccs','cccs-reversed-sense']],['CCVSElm',['ccvs']]].map(([id,names])=>spec('transistor-controlled.json',id,names.length,'controlled source conversion and measured transfer',r=>names.includes(r.name)))
];
const passed=r=>r.pass===true||(r.pass===undefined&&r.status==='PASS');
function stage(report,rows,expected){
 if(!report)return 'NOT_RUN';
 if(rows.some(r=>!passed(r)))return 'FAIL';
 if(report.pass!==true||rows.length!==expected)return 'INCOMPLETE';
 return 'PASS';
}
function coverageState(groups){
 if(!groups.length)return 'NO_DEDICATED_EVIDENCE';
 if(groups.some(g=>g.status==='FAIL'))return 'FAIL';
 if(groups.every(g=>g.status==='PASS'))return 'PASS_SCOPED';
 if(groups.some(g=>g.status==='PASS'))return 'PARTIAL';
 return groups.every(g=>g.status==='NOT_RUN')?'NOT_RUN':'INCOMPLETE';
}
export const evidenceFiles=[...new Set(['native-catalog.json','native-construction.json','native-preview.json',...cases.map(c=>c.file)])];
export function buildCoverage(reports,{commit=null,runId=null}={}){
 const catalog=reports['native-catalog.json'],construction=reports['native-construction.json'],preview=reports['native-preview.json'];
 const placement=catalog?.placement??[],built=construction?.rows??[],previews=preview?.rows??[];
 // Placement list and construction list are actual observations, not a hardcoded inventory.
 // The catalogue report may be absent on a failed build; distinguish incomplete inventory.
 const ids=[...new Set([...placement,...built].map(r=>r.id).filter(x=>typeof x==='string'))].sort();
 const rows=ids.map(id=>{
  const groups=cases.filter(c=>c.id===id).map(c=>{
   const report=reports[c.file],items=(report?.[c.key??'rows']??[]).filter(c.filter);
   return {file:c.file,scope:c.scope,expected:c.count,observed:items.length,passed:items.filter(passed).length,status:stage(report,items,c.count)};
  });
  const pr=previews.filter(r=>r.id===id);
  return {id,placement:stage(catalog,placement.filter(r=>r.id===id),1),
   construction:stage(construction,built.filter(r=>r.id===id),1),
   preview:pr.length?stage(preview,pr,1):'NOT_RUN',electrical:coverageState(groups),evidence:groups};
 });
 const expected=catalog?.coverage?.placeable??construction?.expected??null;
 const inventoryComplete=expected===150&&rows.length===expected&&placement.length===expected&&built.length===expected&&rows.every(r=>r.placement==='PASS'&&r.construction==='PASS');
 const counts=Object.fromEntries(['PASS_SCOPED','PARTIAL','FAIL','INCOMPLETE','NOT_RUN','NO_DEDICATED_EVIDENCE'].map(s=>[s,rows.filter(r=>r.electrical===s).length]));
 return {format:'circuitsim-native-coverage',version:1,commit,runId,expected,inventoryComplete,
  structuralPass:rows.filter(r=>r.placement==='PASS'&&r.construction==='PASS').length,counts,
  missingReports:evidenceFiles.filter(file=>!reports[file]),
  mappedButUnobserved:[...new Set(cases.map(c=>c.id))].filter(id=>!ids.includes(id)),
  scope:'PASS_SCOPED means the dedicated configured fixtures passed, not every parameter, model or variant. Supporting elements and composite substitute circuits do not confer coverage. No VoltSim equivalence inferred.',
  rows};
}
export function releaseCoverageErrors(result){
 const errors=[];
 if(!result.inventoryComplete)errors.push('Native placement/construction inventory incomplete');
 if(result.missingReports.length)errors.push('Missing evidence: '+result.missingReports.join(', '));
 if(result.mappedButUnobserved.length)errors.push('Unobserved mapped variants: '+result.mappedButUnobserved.join(', '));
 for(const state of ['FAIL','PARTIAL','INCOMPLETE','NOT_RUN','NO_DEDICATED_EVIDENCE'])if(result.counts[state])errors.push(state+': '+result.counts[state]);
 if(result.expected!==150||result.counts.PASS_SCOPED!==result.expected)errors.push('All 150 native variants must have scoped PASS evidence');
 if(result.readErrors?.length)errors.push('Unreadable evidence: '+result.readErrors.map(e=>e.file).join(', '));
 return errors;
}
async function main(){
 const args=process.argv.slice(2),strict=args.includes('--release'),dir=resolve(args.find(a=>a!=='--release')??'test-results'),reports={},readErrors=[];
 for(const file of evidenceFiles){
  try{reports[file]=JSON.parse(await readFile(resolve(dir,file),'utf8'));}
  catch(e){if(e.code!=='ENOENT')readErrors.push({file,error:String(e.message??e)});}
 }
 const result={...buildCoverage(reports,{commit:process.env.GITHUB_SHA??null,runId:process.env.GITHUB_RUN_ID??null}),readErrors};
 const releaseErrors=releaseCoverageErrors(result);
 result.releaseEvidenceComplete=releaseErrors.length===0;
 result.releaseErrors=releaseErrors;
 await mkdir(dir,{recursive:true});
 await writeFile(resolve(dir,'native-coverage.json'),JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify({expected:result.expected,inventoryComplete:result.inventoryComplete,structuralPass:result.structuralPass,counts:result.counts,missingReports:result.missingReports,mappedButUnobserved:result.mappedButUnobserved,readErrors,releaseErrors}));
 if(process.env.GITHUB_STEP_SUMMARY){
  const md=['## Native placement coverage','',result.scope,'','| Result | Variants |','|---|---:|','| Structural PASS | '+result.structuralPass+' / '+(result.expected??'?')+' |',...Object.entries(result.counts).map(([k,v])=>'| '+k+' | '+v+' |'),'','| Variant | Structural | Electrical |','|---|---|---|',...result.rows.map(r=>'| '+r.id.replaceAll('|','\\|')+' | '+r.construction+' | '+r.electrical+' |'),''].join('\n');
  await appendFile(process.env.GITHUB_STEP_SUMMARY,md);
 }
 // Preserve the original suite gates. The ledger may be incomplete on a failed build.
 if(readErrors.length||(strict&&releaseErrors.length))process.exitCode=1;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)await main();
