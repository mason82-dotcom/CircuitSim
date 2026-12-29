// Synthetic variant of the PWM topology with independent component values.
export function pwmFixture(){
 const E=(name,x,y,x2,y2,rest={})=>({name,x,y,x2,y2,...rest});
 const W=(x,y,x2,y2,route=[])=>E('Wire',x,y,x2,y2,{segmentPoints:JSON.stringify(route.map(([x,y])=>({x,y})))});
 const V={waveform:0,frequency:50,maxVoltage:6,bias:0,phaseShift:0,dutyCycle:.5,internalResistance:0};
 const D={parameters:{name:null,metadata:0,saturationCurrent:1e-8,seriesResistance:0,emissionCoefficient:1.8,breakdownVoltage:0,forwardCurrent:1}};
 return {name:'Synthetic PWM fixture',chipLayout:null,bundledPresets:'[]',content:JSON.stringify({elements:[
 E('IC555',0,0,100,0),E('MosfetN',300,100,350,100,{is_flipped:true,flags:8,hasBodyDiode:false,enableBodyTerminal:false,thresholdVoltage:1.2,Kn:.05}),
 E('Pot',-75,100,-175,100,{type:'LINEAR',max_resistance:15000,turn_pos:.6}),
 E('Diode',-75,100,-75,0,D),E('Diode',-175,0,-175,100,D),
 E('Resistor',-175,0,-300,0,{resistance:1500}),E('Resistor',350,150,350,275,{resistance:150}),
 E('Ground',50,325,50,350,{symbolType:0}),E('Ground',350,275,350,300,{symbolType:0}),
 E('Rail',350,-75,350,-125,V),E('DCVoltage',-300,200,-300,100,V),
 E('DCMotor',350,50,350,-75,{armInd:.2,armRes:3,torque_constant:.1,I:.01,mu:.03,gearRatio:20}),
 E('Capacitor',-125,250,-125,150,{capacitance:1.5e-7,initialVoltage:.001,internalResistance:0}),
 E('Capacitor',50,325,50,225,{capacitance:2e-9,initialVoltage:.001,internalResistance:0}),
 E('Probe',175,100,175,175,{type:'VOLT',enable_display:false}),
 W(50,-25,175,50,[[175,-25]]),W(-300,0,50,-25,[[-300,-60],[50,-60]]),
 W(-175,0,-75,0),W(-25,50,-75,0,[[-25,0]]),W(-25,100,-25,150),W(-25,150,-125,150),
 W(100,225,50,325,[[100,325]]),W(-125,250,-125,325),W(-125,325,50,325),
 W(-300,200,-125,325,[[-300,325]]),W(-300,100,-300,0),W(175,100,300,100)
 ],plottedValues:[]})};
}
