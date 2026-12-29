// SPDX-License-Identifier: GPL-2.0-or-later
// RF preflight only: never silently replace an adjustable capacitor.
export function fmPreflight(elements){
 const sources=elements.filter(e=>e.name==='FMSource');
 const trimmers=elements.filter(e=>e.name==='TrimmerCapacitor');
 if(!sources.length&&!trimmers.length)return null;
 const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
 const diagnostics=sources.map(e=>{
  const valid=positive(e.carrier_freq)&&positive(e.signal_freq)&&positive(e.max_voltage)&&typeof e.deviation==='number'&&Number.isFinite(e.deviation)&&e.deviation>=0&&e.deviation<e.carrier_freq;
  const peak=valid?e.carrier_freq+e.deviation:null;
  return {uid:e.uid??null,valid,peakFrequencyHz:peak,recommendedMaxStepS:valid?1/(32*peak):null,engine:'FMElm',code:201};
 });
 const tuning=trimmers.map(e=>({uid:e.uid??null,minCapacitance:e.minCapacitance??null,maxCapacitance:e.maxCapacitance??null,turnPos:e.turnPos??null,valid:positive(e.minCapacitance)&&positive(e.maxCapacitance)&&typeof e.turnPos==='number'&&e.turnPos>=0&&e.turnPos<=1,reversedBounds:positive(e.minCapacitance)&&positive(e.maxCapacitance)&&e.minCapacitance>e.maxCapacitance,lawVerified:false,staticLawVerified:true,candidatePartsF:positive(e.minCapacitance)&&positive(e.maxCapacitance)&&typeof e.turnPos==='number'&&e.turnPos>=0&&e.turnPos<=1?[Math.max(e.maxCapacitance*e.turnPos,e.minCapacitance),Math.max(e.maxCapacitance*(1-e.turnPos),e.minCapacitance)]:null}));
 return {sources:diagnostics,trimmers:tuning,conversionReady:false,warnings:['FM-Zeitschritt: mindestens 32 Schritte pro kürzester Trägerperiode als numerischer Startwert, keine Konvergenzgarantie.','Trimmer-Teilkapazitäten statisch aus der untersuchten APK abgeleitet; Laufzeitgleichheit und allgemeine Anschlusszuordnung nicht verifiziert. Nur der enge FM-Topologiekandidat erlaubt einen fixierten Ersatz.']};
}
