// What the peaks leave to the law of small haloes: makes TILTS, FOUND and PACE of src/universe/catalogue/hosts.ts.
// Bundle with esbuild and run as: node cal.mjs PART(0-3) OUT.json
import { Web } from '../../../src/universe/web/tree';
import { above, sample } from '../../../src/universe/address/field';
import { writeFileSync } from 'node:fs';
const part=Number(process.argv[2]), out=process.argv[3]!;
const w=new Web(1,60e6), VARL=0.163001;
const base=[[3,1,-5],[-9,4,2],[14,-7,9],[-3,-12,17]][part]!;  // level 7 tiles
const alphas=Array.from({length:21},(_,i)=>-0.5+i*0.1);
const W=new Float64Array(21),B=new Float64Array(21); let cells=0, allowed=0;
const haloes:number[][]=[]; let vol=0;
const l5=above(1,5,base.map(c=>c*16-4) as any,24);
const longAt=(x:number,y:number,z:number)=>sample(l5,0,x/16,y/16,z/16);
const T0=performance.now();
let done=0;
for(let i=0;i<2;i++)for(let j=0;j<2;j++)for(let m=0;m<4;m++){
  const cell=[base[0]!*4+i+1,base[1]!*4+j+1,base[2]!*4+m] as any;
  const k=w.knot(9,cell); const p=k.peaks; done++;
  vol+=64**3;
  k.patches.forEach((q:any)=>{ if(p.born[q.i]!<=1&&q.end>1){ const x=[p.x,p.y,p.z].map((a:any,c)=>a[q.i]+p.corner[c]); haloes.push([9,p.rung[q.i]!,p.born[q.i]!,p.next[q.i]!,longAt(x[0]!,x[1]!,x[2]!)]); } });
  // excluded: inside any root of chain
  const mask=new Uint8Array(64**3);
  k.chain.forEach((c:any)=>{const P=c.p; for(let a=0;a<P.count;a++){ if(!P.real[a]||P.born[a]!>1)continue; const d=P.next[a]!,D=P.born[a]!; const t=Math.min(1,Math.log(1/D)/Math.log(d/D)); const R=P.radius[a]!*Math.cbrt(2**t*Math.max(1/d,1)**.7);
    const x=[P.x[a]!+P.corner[0]-p.corner[0],P.y[a]!+P.corner[1]-p.corner[1],P.z[a]!+P.corner[2]-p.corner[2]];
    const lo=x.map(v=>Math.max(0,Math.ceil(v-R))),hi=x.map(v=>Math.min(63,Math.floor(v+R)));
    for(let q=lo[0]!;q<=hi[0]!;q++)for(let r=lo[1]!;r<=hi[1]!;r++)for(let s=lo[2]!;s<=hi[2]!;s++) if((q-x[0]!)**2+(r-x[1]!)**2+(s-x[2]!)**2<R*R) mask[(q*64+r)*64+s]=1; }});
  const g=k.ground!; const gd=g.data[0]!, gs=g.scale[0]!;
  for(let q=0;q<64;q++)for(let r=0;r<64;r++)for(let s=0;s<64;s++){ cells++; const o=(q*64+r)*64+s; if(mask[o])continue; allowed++; const d=gd[o]!*gs; if((o&3)) continue; const l=longAt(q+p.corner[0],r+p.corner[1],s+p.corner[2]); for(let a=0;a<21;a++){const e=Math.exp(alphas[a]!*d);W[a]!+=4*e;B[a]!+=4*e*l;} }
}
writeFileSync(out,JSON.stringify({alphas,W:[...W],B:[...B].map((b)=>b/VARL),cells,allowed,vol,haloes}));
console.log('part',part,'tiles',done,((performance.now()-T0)/1000).toFixed(1)+'s','free share',allowed/cells,'haloes',haloes.length);
