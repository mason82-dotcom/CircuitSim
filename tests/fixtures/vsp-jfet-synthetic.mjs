// Independent low-voltage synthetic comparison network.
export function jfetFixture(){
 const E=(name,x,y,x2,y2,rest={})=>({name,x,y,x2,y2,...rest});
 const W=(x,y,x2,y2,route=[])=>E('Wire',x,y,x2,y2,{segmentPoints:JSON.stringify(route.map(([x,y])=>({x,y})))});
 const V={waveform:0,frequency:40,maxVoltage:15,bias:0,phaseShift:0,dutyCycle:.5,internalResistance:0};
 const M={flags:1,value_type:0,decimal_places:2};
 const L={parameters:{name:null,metadata:0,saturationCurrent:1e-10,seriesResistance:.05,emissionCoefficient:3,breakdownVoltage:0,forwardCurrent:1},R:1,G:0,B:0,maxBC:.01};
 const G={symbolType:0};
 return {name:'Synthetic JFET comparison',chipLayout:null,bundledPresets:'[]',content:JSON.stringify({elements:[
 E('Ground',0,100,0,125,G),E('Pot',0,100,100,100,{max_resistance:200,turn_pos:.65,type:'LINEAR'}),
 E('Rail',100,100,150,100,V),
 E('Ammeter',250,50,250,150,{...M,uid:'branch-fet'}),
 E('NJFet',200,200,250,200,{thresholdVoltage:-1.5,Kn:.003,hasBodyDiode:false,enableBodyTerminal:false}),
 E('LED',250,275,250,375,L),E('Ground',250,375,250,400,G),
 E('Ammeter',450,50,450,150,{...M,uid:'branch-r'}),
 E('Resistor',450,150,450,250,{resistance:1000}),E('LED',450,275,450,375,L),E('Ground',450,375,450,400,G),
 E('Voltmeter',50,200,50,300,M),E('Ground',50,300,50,325,G),
 W(450,275,450,250),W(250,275,250,250),W(200,200,250,250,[[200,250]]),
 W(50,200,50,50,[[-25,200],[-25,50]]),W(250,50,50,50),W(450,50,250,50)
 ],plottedValues:[]})};
}
