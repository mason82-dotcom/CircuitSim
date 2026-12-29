// Independent synthetic digital matrix with alternate coordinates/names/frequencies.
export function matrixFixture(){
 const E=(name,x,y,x2,y2,rest={})=>({name,x,y,x2,y2,...rest});
 const es=[],label=(name,x,y)=>es.push(E('NamedNode',x,y,x-100,y,{nameText:name}));
 const clock=(x,y,n,f)=>{es.push(E('Clock',x,y,x-75,y,{flags:5,waveform:5,frequency:f,maxVoltage:5,bias:0,phaseShift:0,dutyCycle:.5,internalResistance:0}));label(n,x,y);};
 clock(25,50,'X',7);clock(25,150,'Y',14);
 for(const [i,n,m] of [[0,'X','NX'],[1,'Y','NY']]){const y=50+100*i;es.push(E('NotGate',200,y,300,y,{voltage:5,slew_rate:.75,ideal:false}));label(n,200,y);label(m,300,y);}
 const definitions=[['NandGate','X','Y','U'],['OrGate','X','Y','V'],['NandGate','X','NY','W'],['NandGate','NX','Y','Z'],['XorGate','X','Y','T'],['NorGate','X','Y','S'],['AndGate','X','Y','K']];
 definitions.forEach(([type,p,q,out],i)=>{const y=500+i*100;es.push(E(type,100,y,200,y,{num_input:2,voltage:5}));label(p,100,y-25);label(q,100,y+25);label(out,200,y);});
 es.push(E('SwitchDPDT',500,225,400,225,{position:0,momentary:false,poleCount:2}));
 label('X',400,150);label('Y',400,175);label('Y',400,225);label('X',400,250);
 // Connect common outputs to separate resistor inputs, not to named aliases.
 const wire=(x,y,x2,y2,route=[])=>es.push(E('Wire',x,y,x2,y2,{segmentPoints:JSON.stringify(route.map(([x,y])=>({x,y})))}));
 es.push(E('LEDMatrix',900,100,1000,100,{rows:8,cols:8,uid:'matrix'}));
 const rowNames=['T','S','X','K',null,null,'S','T'];
 for(let i=0;i<8;i++){const y=125+50*i;es.push(E('Resistor',775,y,875,y,{resistance:680}));if(rowNames[i])label(rowNames[i],775,y);}
 wire(500,150,775,325,[[650,150],[650,325]]);
 wire(500,225,775,375,[[575,225],[575,375]]);
 ['U','V','W','Z','Z','W','V','U'].forEach((n,i)=>label(n,925+50*i,525));
 return {name:'Synthetic matrix',chipLayout:null,bundledPresets:'[]',content:JSON.stringify({elements:es,plottedValues:[]})};
}
