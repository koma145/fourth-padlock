import * as L from '../js/layout.js';
console.log('solids',L.solids.length,'boxes',L.boxes.length,'items',L.items.length);
let bad=0;const t=performance.now();let n=0;
for(const p of L.PATROL){const r=L.findPath(5,0,15,...p);n++;if(!r){bad++;console.log('UNREACHABLE patrol',p)}}
for(const it of L.items){const s=it.stand||[it.x+(it.axis==='x'||it.type==='ward'||it.type==='cab'?(it.dir||0)*.6:0),it.z+(it.axis==='z'&&it.type==='drawer'?it.dir*.6:0)];
 const r=L.findPath(47,3.6,2.5,s[0],it.y,s[1]);n++;const e=r&&r[r.length-1];const d=e?Math.hypot(e.x-s[0],e.z-s[1]):99;if(d>.9){bad++;console.log('far',it.id,it.type,d.toFixed(2))}}
console.log('bad',bad,'avg ms',((performance.now()-t)/n).toFixed(2));
