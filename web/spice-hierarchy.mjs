// SPDX-License-Identifier: GPL-2.0-or-later
// Bounded flattening of named, parameter-free SPICE subcircuits.
// Models are global only; reject local definitions to avoid scope ambiguity.
const need=(v,msg)=>{if(!v)throw Error(msg);};
const token=/^[a-z0-9_.-]{1,48}$/i;
export function flattenSubcircuits(text){
 need(typeof text==='string'&&text.length<=64000,'SUBCKT-Dateigröße ungültig');
 const lines=[];
 for(const raw of text.split(/\r?\n/)){
  const s=raw.trim();if(!s||s.startsWith('*'))continue;
  if(s.startsWith('+')){need(lines.length,'Verwaiste Fortsetzung');lines[lines.length-1]+=' '+s.slice(1).trim();}
  else lines.push(s);
 }
 need(lines.length<=160,'SUBCKT zu groß');
 const blocks=new Map(),models=[];let current=null;
 for(const line of lines){
  const w=line.split(/\s+/),h=w[0].toLowerCase();
  if(h==='.subckt'){
   need(!current&&w.length>=4&&w.length<=10&&w.slice(1).every(x=>token.test(x)),'Ungültige SUBCKT-Deklaration');
   const name=w[1].toLowerCase(),pins=w.slice(2).map(x=>x.toLowerCase());
   need(!blocks.has(name)&&new Set(pins).size===pins.length,'Doppelte SUBCKT-Definition/Pin');
   current={name,pins,lines:[]};blocks.set(name,current);continue;
  }
  if(h==='.ends'){need(current&&w.length<=2&&(w.length===1||w[1].toLowerCase()===current.name),'Ungültiges .ENDS');current=null;continue;}
  if(h==='.model'){need(!current,'Hierarchische lokale MODEL-Sichtbarkeit nicht unterstützt');models.push(line);continue;}
  need(current&&!h.startsWith('.'),'Nicht unterstützte Direktive '+h);current.lines.push(w);
 }
 need(!current&&blocks.size>=1&&blocks.size<=16,'Unvollständige SUBCKT-Hierarchie');
 const called=new Set();
 for(const b of blocks.values()){
  const names=new Set();for(const w of b.lines){const h=w[0].toLowerCase();need(token.test(h)&&!names.has(h),'Doppelter/ungültiger Instanzname');names.add(h);
   if(h[0]==='x'){const child=w.at(-1).toLowerCase();need(blocks.has(child),'Unbekanntes SUBCKT '+child);need(w.length===blocks.get(child).pins.length+2&&w.slice(1).every(x=>token.test(x)),'SUBCKT-Pinzahl/Parameter nicht unterstützt');called.add(child);}
  }
 }
 const roots=[...blocks.keys()].filter(k=>!called.has(k));need(roots.length===1,'Genau ein eindeutiges Wurzel-SUBCKT erforderlich');
 const root=blocks.get(roots[0]);need(root.pins.length===3,'Wurzel benötigt drei Pins');
 let nextNode=0,nextElm=0;const out=[],visited=new Set(),used=new Set(root.pins);
 const fresh=()=>{let n;do{n='cs_h_'+nextNode++;}while(used.has(n));used.add(n);return n;};
 function expand(b,bindings,stack){
  need(stack.length<8&&!stack.includes(b.name),'Rekursive/zu tiefe SUBCKT-Hierarchie');visited.add(b.name);
  const local=new Map(bindings);
  const instanceNames=new Map(b.lines.filter(w=>w[0][0].toLowerCase()!=='x').map(w=>[w[0].toLowerCase(),w[0][0].toLowerCase()+'flat'+nextElm++]));
  const node=x=>{const n=x.toLowerCase();need(token.test(n)&&n!=='0','Globale Masse in hierarchischem SUBCKT nicht unterstützt');if(!local.has(n))local.set(n,fresh());return local.get(n);};
  for(const w of b.lines){
   const kind=w[0][0].toLowerCase();
   if(kind==='x'){const child=blocks.get(w.at(-1).toLowerCase());expand(child,child.pins.map((p,i)=>[p,node(w[i+1])]),[...stack,b.name]);continue;}
   const count=({r:2,c:2,l:2,d:2,q:3,j:3,m:4,e:4,g:4,f:2,h:2,v:2})[kind];
   const controlled=kind==='f'||kind==='h';
   need(count&&w.length===count+2+(controlled?1:0),'Unbekannte oder nicht unterstützte Instanz '+w[0]);
   const reference=controlled?instanceNames.get(w[count+1].toLowerCase()):null;
   if(controlled)need(reference&&reference.startsWith('v'),'Messquelle muss in derselben SUBCKT-Instanz liegen');
   out.push([instanceNames.get(w[0].toLowerCase()),...w.slice(1,count+1).map(node),...(controlled?[reference]:[]),w.at(-1)].join(' '));
   need(out.length<=64,'Expandiertes SUBCKT zu groß');
  }
 }
 expand(root,root.pins.map(p=>[p,p]),[]);need(visited.size===blocks.size,'Nicht erreichbare SUBCKT-Definition');
 return {text:['.SUBCKT '+root.name+' '+root.pins.join(' '),...out,'.ENDS '+root.name,...models].join('\n'),definitionCount:blocks.size,expandedElementCount:out.length};
}
