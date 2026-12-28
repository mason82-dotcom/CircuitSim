export function fixture(){
 const common={};
 const el=(name,x,y,x2,y2,more={})=>({...common,name,x,y,x2,y2,...more});
 const elements=[
  el('ACVoltage',0,100,0,0,{waveform:1,frequency:60,maxVoltage:2,bias:0,phaseShift:0,dutyCycle:.5,internalResistance:0}),
  el('Resistor',0,0,100,0,{resistance:50}),
  el('Inductor',100,0,100,100,{inductance:.1}),
  el('Wire',100,100,0,100,{segmentPoints:'[]'}),
  el('Post',100,100,100,100),{name:'Text',text:'Synthetic fixture'}
 ];
 return {name:'Synthetic interoperability fixture',content:JSON.stringify({elements,plottedValues:[]}),bundledPresets:'[]',chipLayout:null};
}
