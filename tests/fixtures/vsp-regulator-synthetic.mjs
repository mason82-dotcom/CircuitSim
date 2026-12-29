// Synthetic independent fixture, not a copied VoltSim gallery export.
export function regulatorFixture(){
 const E=(name,x,y,x2,y2,rest={})=>({name,x,y,x2,y2,...rest});
 const W=(x,y,x2,y2)=>E('Wire',x,y,x2,y2,{segmentPoints:'[]'});
 const R=(x,y,x2,y2,resistance)=>E('Resistor',x,y,x2,y2,{resistance});
 return {name:'Synthetic regulator test',chipLayout:null,bundledPresets:'[]',content:JSON.stringify({elements:[
 E('Opamp',0,100,100,100,{flags:8,Gain:50000,Max_Output:15,Min_Output:-15}),
 E('NTransistor',100,25,100,-25,{flags:1,height:25,beta:120}),
 E('TriangleSource',-250,-25,-300,-25,{waveform:3,frequency:100,maxVoltage:1,bias:18,phaseShift:0,dutyCycle:.5,internalResistance:0}),
 E('Ground',-75,250,-75,275,{symbolType:0}),
 E('ZenerDiode',-75,175,-75,75,{breakdown_voltage:5.1,parameters:{name:null,metadata:0,saturationCurrent:1.7e-7,seriesResistance:0,emissionCoefficient:2,breakdownVoltage:5.1,forwardCurrent:1}}),
 R(-250,-25,-75,-25,100),R(-75,75,-75,-25,10000),
 R(200,-25,200,75,1000),R(200,125,200,250,1000),R(350,150,350,250,2000),
 W(-75,-25,75,-25),W(-75,75,0,75),W(100,25,100,100),W(125,-25,200,-25),
 W(200,75,200,125),W(0,125,200,125),W(-75,175,-75,250),
 W(-75,250,200,250),W(200,250,350,250),W(200,-25,350,-25),W(350,-25,350,150)
 ],plottedValues:[]})};
}
