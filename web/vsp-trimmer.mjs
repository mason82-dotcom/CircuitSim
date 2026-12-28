// SPDX-License-Identifier: GPL-2.0-or-later
// Observed VoltSim static two-section law. Pin geometry and runtime
// adjustment are NOT inferred from this candidate.
const finite=(x,lo,hi)=>typeof x==='number'&&Number.isFinite(x)&&x>=lo&&x<=hi;
export function trimmerParts(e){
 if(!finite(e?.maxCapacitance,1e-15,10)||!finite(e?.minCapacitance,1e-15,10)||!finite(e?.turnPos,0,1))throw Error('Trimmerparameter ungültig');
 return [Math.max(e.maxCapacitance*e.turnPos,e.minCapacitance),Math.max(e.maxCapacitance*(1-e.turnPos),e.minCapacitance)];
}
export function makeTrimmerCandidate(e){
 const [c1,c2]=trimmerParts(e);
 // Independent native capacitors, with explicit A/B/M terminals.
 // Export only; do not silently replace any current schematic.
 const elements=[
  '<c x="96 96 256 96" f="2" c="'+c1+'" iv="0" sr="0"/>',
  '<c x="96 192 256 192" f="2" c="'+c2+'" iv="0" sr="0"/>',
  '<ln x="96 96 64 96" f="0" te="TRIM_A"/>',
  '<ln x="96 192 64 192" f="0" te="TRIM_B"/>',
  '<ln x="256 96 288 96" f="0" te="TRIM_M"/>',
  '<ln x="256 192 288 192" f="0" te="TRIM_M"/>'
 ];
 return {format:'circuitsim-trimmer-static-candidate',version:1,parameters:{maxCapacitance:e.maxCapacitance,minCapacitance:e.minCapacitance,turnPos:e.turnPos},
  sections:[{from:'TRIM_A',to:'TRIM_M',capacitance:c1},{from:'TRIM_B',to:'TRIM_M',capacitance:c2}],
  reversedBounds:e.minCapacitance>e.maxCapacitance,adjustableDuringSimulation:false,originalPinMappingVerified:false,electricalEquivalent:false,
  xml:'<cir f="1" ts="0.000001" ic="10" cb="50" pb="50" vr="5">'+elements.join('')+'</cir>'};
}

// Opt-in CircuitSim extension, not portable to an unmodified CircuitJS engine.
export function makeDynamicTrimmerCandidate(e,group='trimmer1'){
 if(typeof group!=='string'||!/^[-A-Za-z0-9_]{1,48}$/.test(group)||!finite(e?.maxCapacitance,1e-15,1e-3)||!finite(e?.minCapacitance,1e-15,e.maxCapacitance))throw Error('Dynamischer Trimmer: 1 fF bis 1 mF, Cmin <= Cmax, gültige Gruppen-ID erforderlich');
 const candidate=makeTrimmerCandidate(e);
 let i=0;
 const xml=candidate.xml.replace(/<c /g,()=>'<c csTrim="'+[group,i++,e.maxCapacitance,e.minCapacitance,e.turnPos].join(':')+'" ');
 if(i!==2)throw Error('Expected two capacitor sections');
 return {...candidate,format:'circuitsim-trimmer-dynamic-candidate',group,adjustableDuringSimulation:true,requiresPatchedEngine:true,xml};
}
