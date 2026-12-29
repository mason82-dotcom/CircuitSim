// Independent synthetic six-channel level indicator.
export function barFixture(){
 const E=(name,x,y,x2,y2,rest={})=>({name,x,y,x2,y2,...rest});
 const W=(x,y,x2,y2,route=[])=>E('Wire',x,y,x2,y2,{segmentPoints:JSON.stringify(route.map(([x,y])=>({x,y})))});
 const V={waveform:0,frequency:40,maxVoltage:15,bias:0,phaseShift:0,dutyCycle:.5,internalResistance:0};
 const G={symbolType:0},D={name:null,metadata:0,saturationCurrent:1e-8,seriesResistance:0,emissionCoefficient:2,forwardCurrent:1};
 const es=[E('LEDBar',500,100,600,100,{size:6,ledColor:-16776961,maxBC:.02,uid:'bar'}),
 E('Pot',0,500,100,500,{max_resistance:100,turn_pos:.8,type:'LINEAR',is_flipped:true}),E('Ground',0,500,0,525,G),E('Rail',100,500,150,500,V),E('Ground',800,400,800,425,G)];
 for(let i=0;i<6;i++){
  const y=125+50*i;
  es.push(E('Resistor',650,y,750,y,{resistance:1500}),W(625,y,650,y),W(750,y,800,y));
  if(i<5)es.push(E('ZenerDiode',475,y,375,y,{parameters:{...D,breakdownVoltage:10-i*2},breakdown_voltage:10-i*2}),W(375,y,50,y));
  else es.push(W(475,y,50,y));
  if(i>0)es.push(W(50,y-50,50,y),W(800,y-50,800,y));
 }
 es.push(W(50,375,50,450),W(800,375,800,400),E('Post',50,375,150,375));
 return {name:'Synthetic LED bar',chipLayout:null,bundledPresets:'[]',content:JSON.stringify({elements:es,plottedValues:[]})};
}
