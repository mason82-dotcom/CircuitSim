// Independent low-voltage two-transistor analog reference (not a 7805 copy).
export function discreteFixture(){
 const E=(name,x,y,x2,y2,rest={})=>({name,x,y,x2,y2,...rest});
 const es=[],L=(n,x,y)=>es.push(E('NamedNode',x,y,x-75,y,{nameText:n}));
 es.push(E('Rail',50,50,0,50,{waveform:0,frequency:40,maxVoltage:12,bias:0,phaseShift:0,dutyCycle:.5,internalResistance:0}));L('in',50,50);
 es.push(E('Ground',50,350,50,375,{symbolType:0}));L('gnd',50,350);
 // PNP diode-connected above the reference resistor, NPN emitter follower.
 es.push(E('PTransistor',200,100,250,100,{height:25,beta:40}));L('in',250,75);
 es.push(E('Wire',200,100,250,125,{segmentPoints:'[{"x":200,"y":125}]'}));
 // Same node is connected via explicit wire to NPN base and reference resistor.
 es.push(E('Wire',250,125,350,125,{segmentPoints:'[]'}));
 es.push(E('NTransistor',350,125,400,125,{height:25,beta:90}));L('in',400,100);L('out',400,150);
 es.push(E('Wire',250,125,250,200,{segmentPoints:'[]'}));
 es.push(E('Resistor',250,200,250,300,{resistance:10000}));L('gnd',250,300);
 es.push(E('Resistor',500,200,500,300,{resistance:2000}));L('out',500,200);L('gnd',500,300);
 es.push(E('Probe',600,150,650,150,{type:'VOLT',enable_display:true}));L('out',600,150);
 return {name:'Synthetic discrete follower',chipLayout:null,bundledPresets:'[]',content:JSON.stringify({elements:es,plottedValues:[]})};
}
