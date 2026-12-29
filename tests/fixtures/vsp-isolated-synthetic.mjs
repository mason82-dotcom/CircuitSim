// Independent synthetic topology fixtures; no gallery data.
const E=(name,x,y,x2,y2,rest={})=>({name,x,y,x2,y2,...rest});
const W=(x,y,x2,y2,route=[])=>E('Wire',x,y,x2,y2,{segmentPoints:JSON.stringify(route.map(([x,y])=>({x,y})))});
const V=(maxVoltage,waveform=0,frequency=40)=>({waveform,frequency,maxVoltage,bias:0,phaseShift:0,dutyCycle:.5,internalResistance:0});
const G={symbolType:0};
const project=(name,elements,plottedValues=[])=>({name,chipLayout:null,bundledPresets:'[]',content:JSON.stringify({elements,plottedValues})});
export function triodeFixture(){
 return project('Synthetic triode',[
 E('Triode',200,200,300,200),E('Rail',300,25,300,0,V(180)),
 E('Resistor',300,25,300,125,{resistance:82000}),
 E('Resistor',275,275,275,375,{resistance:2200}),E('Ground',275,375,275,400,G),
 E('Capacitor',450,125,450,225,{capacitance:4.7e-8,initialVoltage:.001,internalResistance:0}),
 E('Resistor',450,225,450,325,{resistance:680000,uid:'out'}),E('Ground',450,325,450,350,G),
 E('Pot',0,350,100,350,{max_resistance:47000,turn_pos:.8,type:'LINEAR'}),
 E('Ground',0,350,0,375,G),E('ACRail',100,350,150,350,{...V(.5,1,120),uid:'in'}),
 W(300,125,450,125),W(200,200,50,300,[[50,200]])
 ],[{channelId:0,elementId:'in',property:0},{channelId:1,elementId:'out',property:0}]);
}
export function optoFixture(position=1){
 return project('Synthetic isolated switch',[
 E('OptoCoupler',300,200,400,200),E('Rail',100,25,100,0,V(4)),
 E('Switch',100,25,100,100,{position,momentary:false}),
 E('Resistor',100,100,100,225,{resistance:470}),
 E('Ground',275,275,275,300,G),
 E('Bulb',500,125,500,225,{rated_power:.1,rated_volt:6,warmup_t:.01,cooldown_t:.01}),
 E('DCVoltage',650,275,650,125,V(6)),
 W(100,225,275,225),W(425,225,500,225),W(500,125,650,125),W(425,275,650,275)
 ]);
}
