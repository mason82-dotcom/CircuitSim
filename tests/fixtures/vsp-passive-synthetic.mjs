// Synthetic independent branched grounded DC network.
// 12 V -> 1k series -> (2k || 2k) -> ground. Expected midpoint 6 V.
export function passiveFixture(){
 const E=(name,x,y,x2,y2,rest={})=>({name,x,y,x2,y2,...rest});
 const W=(x,y,x2,y2,route=[])=>E('Wire',x,y,x2,y2,{segmentPoints:JSON.stringify(route.map(([x,y])=>({x,y})))});
 return {name:'Synthetic passive network',chipLayout:null,bundledPresets:'[]',content:JSON.stringify({elements:[
  E('DCVoltage',0,200,0,0,{waveform:0,frequency:40,maxVoltage:12,bias:0,phaseShift:0,dutyCycle:.5,internalResistance:0,uid:'supply'}),
  E('Resistor',0,0,100,0,{resistance:1000,uid:'series',label:'R1'}),
  E('Resistor',100,0,100,200,{resistance:2000,uid:'branch-a',label:'R2'}),
  E('Resistor',200,0,200,200,{resistance:2000,uid:'branch-b',label:'R3'}),
  W(100,0,200,0),W(0,200,100,200),W(100,200,200,200),
  E('Ground',100,200,100,225,{symbolType:0,uid:'ground'}),
  E('Post',100,0,100,0)
 ],plottedValues:[{channelId:0,elementId:'branch-a',property:0}]})};
}
