// SPDX-License-Identifier: GPL-2.0-or-later
// Explicit terminal graph. Named links are opt-in, exact-case, and conflict checked.
import {wireVertices} from './vsp-analysis.mjs';
import {anchor} from './vsp-isolated.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
const key=p=>p.join(',');
export function resolveNamedNets(elements,ports,{explicitCrossings=false}={}){
 need(Array.isArray(elements)&&elements.length<=2000&&Array.isArray(ports)&&ports.length===elements.length,'Netzlistenformat ungültig');
 const parent=new Map(),points=new Map(),segments=[],terminals=[];
 function add(p){need(Array.isArray(p)&&p.length===2&&p.every(v=>Number.isSafeInteger(v)&&Math.abs(v)<=1000000),'Ungültiger Pin');const k=key(p);if(!parent.has(k)){parent.set(k,k);points.set(k,p);}return k;}
 function find(k){let r=k;while(parent.get(r)!==r)r=parent.get(r);while(k!==r){const p=parent.get(k);parent.set(k,r);k=p;}return r;}
 function join(a,b){const x=find(add(a)),y=find(add(b));if(x!==y)parent.set(y,x);}
 for(let i=0;i<elements.length;i++){
  const e=elements[i],ps=ports[i];
  need(Array.isArray(ps)&&ps.length<=64,'Pinliste ungültig');
  if(e.name==='Wire'){
   need(ps.length===0,'Leitung mit zusätzlichen Pins');
   const v=wireVertices(e).map(p=>[p.x,p.y]);
   for(let j=1;j<v.length;j++){join(v[j-1],v[j]);segments.push([v[j-1],v[j]]);}
  }else if(['NamedNode','Post','Text'].includes(e.name))need(ps.length===0,'Marker mit zusätzlichen Pins');
  else {need(ps.length>0&&new Set(ps.map(key)).size===ps.length,'Fehlende oder doppelte Pins');ps.forEach((p,pin)=>{add(p);terminals.push({index:i,pin,point:p});});}
 }
 need(points.size<=4096&&segments.length<=512&&points.size*segments.length<=2000000,'Netzgraph zu groß');
 const labels=new Map(),geoNames=new Map();
 for(let i=0;i<elements.length;i++){
  const e=elements[i];
  if(e.name!=='NamedNode'&&e.name!=='Post')continue;
  const p=anchor(e),k=key(p);
  need(points.has(k),'Freier '+e.name+' an '+k);
  if(e.name==='Post')continue;
  const name=e.nameText;
  need(typeof name==='string'&&name.length>0&&name.length<=256&&!/[\u0000-\u001f\u007f]/.test(name),'Ungültiger Netzname');
  const root=find(k),previous=geoNames.get(root);
  need(previous===undefined||previous===name,'Unterschiedliche Netznamen bereits geometrisch verbunden: '+previous+' / '+name);
  geoNames.set(root,name);
  if(!labels.has(name))labels.set(name,[]);
  labels.get(name).push({index:i,point:p,geometryRoot:root});
 }
 const geometryEvidence={sameNetInteriorTouches:0,sameNetOverlaps:0,unconnectedCrossings:0};
 // Optional policy accepts only already-connected overlaps or pure interior crossings; never unions geometry here.
 for(const p of points.values())for(const [a,b] of segments){
  const inner=a[0]===b[0]?p[0]===a[0]&&p[1]>Math.min(a[1],b[1])&&p[1]<Math.max(a[1],b[1]):p[1]===a[1]&&p[0]>Math.min(a[0],b[0])&&p[0]<Math.max(a[0],b[0]);
  if(inner){need(explicitCrossings&&find(key(p))===find(key(a)),'Nicht aufgelöster Leitungsinnenpunkt');geometryEvidence.sameNetInteriorTouches++;}
 }
 for(let i=0;i<segments.length;i++)for(let j=i+1;j<segments.length;j++){
  const [a,b]=segments[i],[c,d]=segments[j],lo=[Math.max(Math.min(a[0],b[0]),Math.min(c[0],d[0])),Math.max(Math.min(a[1],b[1]),Math.min(c[1],d[1]))],hi=[Math.min(Math.max(a[0],b[0]),Math.max(c[0],d[0])),Math.min(Math.max(a[1],b[1]),Math.max(c[1],d[1]))];
  if(lo[0]>hi[0]||lo[1]>hi[1])continue;
  const k=key(lo),single=key(lo)===key(hi),end1=[key(a),key(b)].includes(k),end2=[key(c),key(d)].includes(k);
  if(single&&end1&&end2)continue;
  if(explicitCrossings&&find(key(a))===find(key(c))){geometryEvidence.sameNetOverlaps++;continue;}
  if(explicitCrossings&&single&&!end1&&!end2&&!points.has(k)&&(a[0]===b[0])!==(c[0]===d[0])){geometryEvidence.unconnectedCrossings++;continue;}
  throw Error('Leitungskreuzung oder Überlappung');
 }
 const geometryNetCount=new Set([...points.keys()].map(find)).size;
 for(const instances of labels.values())for(const p of instances.slice(1))join(instances[0].point,p.point);
 const roots=new Map();
 for(const [k,p] of points){const root=find(k);if(!roots.has(root))roots.set(root,{name:'N'+roots.size,sourceName:null,vertices:[],terminals:[]});roots.get(root).vertices.push(p);}
 for(const [name,instances] of labels){const n=roots.get(find(key(instances[0].point)));need(n.sourceName===null,'Netznamenskonflikt');n.sourceName=name;}
 for(const t of terminals)roots.get(find(key(t.point))).terminals.push(t);
 for(const n of roots.values())need(n.terminals.length>=2,'Freies oder nicht vollständig angeschlossenes Netz '+(n.sourceName??n.name));
 const pinNets=ports.map(ps=>ps.map(p=>roots.get(find(key(p))).name));
 return {nets:[...roots.values()],pinNets,geometryNetCount,geometryEvidence,wireSegments:segments.length,namedGroups:[...labels].map(([name,instances])=>({name,instances,geometryGroupCount:new Set(instances.map(i=>i.geometryRoot)).size,target:roots.get(find(key(instances[0].point))).name}))};
}
