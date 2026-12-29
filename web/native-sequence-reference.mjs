// SPDX-License-Identifier: GPL-2.0-or-later
// Reference expressed as an index into a bit string, independent of the
// engine's signed 32-bit storage words.
export function packSequence(bits){
 if(typeof bits!=='string'||!/^[01]+$/.test(bits)||bits.length>4096)throw Error('Invalid sequence');
 const words=new Int32Array(Math.ceil(bits.length/32));
 for(let j=0;j<bits.length;j++)if(bits[j]==='1')words[j>>>5]|=1<<(j%32);
 return Array.from(words);
}
export function sequencePhases(bits,once){
 packSequence(bits);
 const phases=[];
 let index=0,clock=0,q=0;
 const push=(clk,reset,label)=>{
  if(reset){q=Number(bits[0]);index=1;}
  else if(clk&&!clock){
   if(index>=bits.length){if(once)q=0;else{index=0;q=Number(bits[index++]);}}
   else q=Number(bits[index++]);
  }
  clock=clk;
  phases.push({inputs:[clk,reset],expected:q,label});
 };
 push(0,0,'initial');
 // Include an uninterrupted second traversal, or the exhausted play-once state.
 for(let j=0;j<2*bits.length+2;j++){
  push(1,0,'rising '+j);
  push(1,0,'high hold '+j);
  push(0,0,'falling '+j);
 }
 // Reset while clock is high; reset release must not create another edge.
 push(1,1,'reset high');push(1,1,'reset held');push(1,0,'reset released high');
 push(0,0,'clock falls');
 for(let j=0;j<4;j++){push(1,0,'restart rising '+j);push(0,0,'restart falling '+j);}
 // Reset with clock low must emit the first bit immediately.
 push(0,1,'reset low');push(0,0,'release low');push(1,0,'first rising after reset');
 return phases;
}
