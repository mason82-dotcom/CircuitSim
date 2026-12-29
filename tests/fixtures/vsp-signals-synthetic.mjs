// Independent synthetic signal topologies with different electrical values.
const E=(name,x,y,x2,y2,rest={})=>({name,x,y,x2,y2,...rest});
const W=(x,y,x2,y2,route=[])=>E('Wire',x,y,x2,y2,{segmentPoints:JSON.stringify(route.map(([x,y])=>({x,y})))});
const G={symbolType:0},V={waveform:0,frequency:40,maxVoltage:6,bias:0,phaseShift:0,dutyCycle:.5,internalResistance:0};
const D={parameters:{name:null,metadata:0,saturationCurrent:1e-9,seriesResistance:0,emissionCoefficient:1.8,breakdownVoltage:0,forwardCurrent:1}};
const L={...D,R:1,G:0,B:0,maxBC:.01};
const C=capacitance=>({capacitance,initialVoltage:.001,internalResistance:0});
const project=(name,elements)=>({name,chipLayout:null,bundledPresets:'[]',content:JSON.stringify({elements,plottedValues:[]})});
export function frequencyFixture(){
 return project('Synthetic frequency meter',[
 E('IC555',300,200,400,200),E('Rail',350,100,350,50,V),
 E('Resistor',100,100,100,200,{resistance:2000}),E('Resistor',100,250,100,350,{resistance:10000}),
 E('Pot',0,400,100,400,{max_resistance:20000,turn_pos:.5,type:'LINEAR'}),
 E('Capacitor',100,450,100,550,C(1e-6)),E('Ground',100,550,100,575,G),
 E('Ground',400,425,400,450,G),E('Resistor',550,300,650,300,{resistance:680}),
 E('LED',650,300,650,400,L),E('Ground',650,400,650,425,G),
 E('Freqmeter',550,150,650,150,{type:'FREQUENCY',historySize:500}),E('Ground',650,150,650,175,G),
 W(350,100,350,175),W(100,100,350,100),W(100,200,100,250),W(100,250,275,250),
 W(100,350,50,350),W(50,350,0,400,[[-25,350],[-25,400]]),
 W(100,400,100,450),W(275,300,275,350),W(275,350,100,400,[[225,350],[225,400]]),
 W(475,250,350,175,[[475,175]]),W(475,300,550,300),W(550,300,550,150),
 E('Post',-25,350,75,350),E('Post',-25,400,75,400)
 ]);
}
export function fmFixture(){
 return project('Synthetic FM detector',[
 E('FMSource',0,0,-50,0,{max_voltage:8,carrier_freq:20000,signal_freq:200,deviation:2000}),
 E('Resistor',0,0,100,0,{resistance:220}),E('Inductor',100,0,100,100,{inductance:.004}),
 E('Ground',100,100,100,125,G),E('TrimmerCapacitor',250,0,250,100,{maxCapacitance:50e-9,minCapacitance:1e-9,turnPos:.4}),
 E('Ground',250,100,250,125,G),E('Diode',300,0,400,0,D),E('Probe',450,0,450,-75,{type:'VOLT',enable_display:true}),
 E('Capacitor',450,0,450,100,C(100e-9)),E('Ground',450,100,450,125,G),
 E('Resistor',500,0,600,0,{resistance:1000}),E('LED',650,0,650,100,L),E('Ground',650,100,650,125,G),
 W(100,0,250,0),W(300,50,250,100,[[300,100]]),W(250,0,300,0),W(400,0,450,0),W(450,0,500,0),W(600,0,650,0)
 ]);
}
