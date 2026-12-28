// Independent synthetic relaxation topology; deliberately different values.
export function relaxationFixture(diac=true){
 const E=(name,x,y,x2,y2,rest={})=>({name,x,y,x2,y2,...rest});
 const W=(x,y,x2,y2,route=[])=>E('Wire',x,y,x2,y2,{segmentPoints:JSON.stringify(route.map(([x,y])=>({x,y})))});
 return {name:'Synthetic relaxation fixture',chipLayout:null,bundledPresets:'[]',content:JSON.stringify({elements:[
 E('Rail',0,100,-50,100,{waveform:0,frequency:40,maxVoltage:40,bias:0,phaseShift:0,dutyCycle:.5,internalResistance:0}),
 E('Pot',50,100,150,100,{max_resistance:10000,turn_pos:.4,type:'LINEAR'}),
 E('Resistor',200,100,300,100,{resistance:10000,uid:'charge'}),
 E('Capacitor',300,100,300,200,{capacitance:1e-7,initialVoltage:.001,internalResistance:0,uid:'cap'}),
 E('Ground',300,200,300,225,{symbolType:0}),
 ...(diac?[E('Diac',400,100,500,100,{on_resistance:100,off_resistance:1e8,breakdown:20,hold_current:.001}),E('Resistor',500,100,600,100,{resistance:1000})]:[E('Resistor',400,100,500,100,{resistance:1000}),E('SparkGap',500,100,600,100,{onResistance:100,offResistance:1e8,BVoltage:20,HoldingCurrent:.001})]),
 E('LED',600,100,600,200,{parameters:{name:null,metadata:0,saturationCurrent:1e-10,seriesResistance:.05,emissionCoefficient:3,breakdownVoltage:0,forwardCurrent:1},R:1,G:0,B:0,maxBC:.01}),
 E('Ground',600,200,600,225,{symbolType:0}),
 ...(diac?[E('Probe',300,100,300,50,{type:'VOLT',enable_display:true})]:[E('Voltmeter',400,200,400,300,{flags:1,value_type:0,decimal_places:1}),E('Ground',400,300,400,325,{symbolType:0}),W(400,100,400,200)]),
 W(0,100,50,100),W(0,50,100,50),W(0,50,0,100),W(150,100,200,100),W(300,100,400,100),
 E('Post',0,50,100,50)
 ],plottedValues:[]})};
}
