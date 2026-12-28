// SPDX-License-Identifier: GPL-2.0-or-later
// Strict arithmetic AST -> native CircuitJS expression. Never eval input.
// Two distinct voltage nodes only; no implicit ground, time, current or code.
import {spiceNumber} from './transistor-library.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
const node=/^[a-z0-9_.-]{1,48}$/i;
export function compileBehavior(raw){
 need(typeof raw==='string'&&raw.length<=1024,'Verhaltensausdruck zu lang');
 let text=raw.trim();const m=/^([VI])\s*=\s*(.+)$/i.exec(text);need(m,'B-Quelle benötigt V= oder I=');
 text=m[2].trim();if(text.startsWith('{')&&text.endsWith('}'))text=text.slice(1,-1).trim();
 const refs=[],tokens=[];let i=0;
 while(i<text.length){
  const tail=text.slice(i);const ws=/^\s+/.exec(tail);if(ws){i+=ws[0].length;continue;}
  const v=/^V\s*\(\s*([a-z0-9_.-]+)\s*,\s*([a-z0-9_.-]+)\s*\)/i.exec(tail);
  if(v){const pair=v.slice(1).map(x=>x.toLowerCase());need(pair.every(x=>node.test(x))&&pair[0]!==pair[1],'Zwei unterschiedliche explizite Spannungsknoten erforderlich');
   for(const n of pair)if(!refs.includes(n))refs.push(n);
   need(refs.length<=2,'Maximal zwei Spannungsknoten');tokens.push({kind:'voltage',pair});i+=v[0].length;continue;}
  const n=/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?(?:meg|[tgkmunpf])?/i.exec(tail);
  if(n){const value=spiceNumber(n[0]);need(Math.abs(value)<=1e12,'Konstante außerhalb Bereich');tokens.push({kind:'number',value});i+=n[0].length;continue;}
  const ident=/^[a-z][a-z0-9_]*/i.exec(tail);
  if(ident){const name=ident[0].toLowerCase();need(['abs','min','max'].includes(name),'Nicht unterstützte Funktion '+name);tokens.push({kind:'function',name});i+=ident[0].length;continue;}
  const ch=tail[0];need('+-*(),'.includes(ch),'Nicht unterstützter Ausdrucksoperator '+ch);tokens.push({kind:ch});i++;
 }
 need(tokens.length>0&&tokens.length<=128&&refs.length===2,'Ausdruck benötigt zwei Spannungsknoten');
 let pos=0,depth=0;const peek=()=>tokens[pos]?.kind;
 const take=k=>{need(peek()===k,'Erwartet: '+k);return tokens[pos++];};
 const bounded=fn=>{need(++depth<=24,'Ausdruck zu tief');try{return fn();}finally{depth--;}};
 function primary(){return bounded(()=>{
  if(peek()==='number')return String(take('number').value);
  if(peek()==='voltage'){const p=take('voltage').pair;return '('+p.map(n=>refs.indexOf(n)===0?'a':'b').join('-')+')';}
  if(peek()==='('){take('(');const v=add();take(')');return '('+v+')';}
  if(peek()==='function'){const n=take('function').name;take('(');const a=add();let b='';if(n!=='abs'){take(',');b=','+add();}take(')');return n+'('+a+b+')';}
  throw Error('Ungültiger Ausdruck');
 });}
 function unary(){return bounded(()=>{if(peek()==='-'||peek()==='+'){const op=tokens[pos++].kind;const a=unary();return op==='-'?'(-'+a+')':a;}return primary();});}
 function mul(){let a=unary();while(peek()==='*'){take('*');a='('+a+'*'+unary()+')';}return a;}
 function add(){let a=mul();while(peek()==='+'||peek()==='-'){const op=tokens[pos++].kind;a='('+a+op+mul()+')';}return a;}
 const expression=add();need(pos===tokens.length,'Überzählige Ausdruckstokens');
 return {mode:m[1].toUpperCase(),refs,expression};
}
