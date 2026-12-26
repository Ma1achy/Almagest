// Regions whose 90 % light spheres touch, measured as one region, as an aperture on the sky would take them. argv: sizes.json; GATHER=0 for the old gas
import { readFileSync } from 'node:fs';
const P='/src/';const {findScenario}=await import(P+'makers/galaxy/presets') as any;const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural') as any;const Fr=await import(P+'makers/galaxy/physics/nebular/front') as any;
const c=generateProceduralSplats({...findScenario('milky_way')!.params,gatheredClouds:process.env.GATHER!=='0'}).structureCtx,pc=1000*c.gas!.kpcPerUnit,all=c.hii!.clusters as any[],S=new Map((JSON.parse(readFileSync(process.argv[2]!,'utf8')) as any[]).map(x=>[x.id,x]));
const q=(a:number[],p:number)=>{a=[...a].sort((x,y)=>x-y);return a[Math.floor(p*(a.length-1))]!;},s3=(a:number[])=>a.length?[.16,.5,.84].map(p=>q(a,p).toPrecision(3)).join('/'):'-';
// Regions not measured get the median of measured ones of their age: size over the even-gas law, light kept.
const bins=[0,.5,1,2,3,4,99],bin=(a:number)=>bins.findIndex((b,i)=>a>=b&&a<bins[i+1]!),mid=bins.slice(0,-1).map((_,i)=>{const v=[...S.values()].filter(x=>bin(x.age)===i);return{d90:q(v.map(x=>x.D90/x.even),.5),d50:q(v.map(x=>x.D50/x.even),.5),k:q(v.map(x=>x.kept*x.qH/x.q),.5)};});
const list=all.map(x=>{const m=S.get(x.id) as any,e=Fr.spitzer(x.q,100,Math.max(x.ageMyr,.02)),b=mid[bin(x.ageMyr)]!;return{id:x.id,at:x.centre.map((v:number)=>v*pc),age:x.ageMyr,D90:m?m.D90:b.d90*e,D50:m?m.D50:b.d50*e,Q:(m?m.kept*m.qH:b.k*x.q)/1e49};});
let hit=0;for(const x of all)if(S.has(x.id))hit++;console.log(all.length,'regions,',hit,'measured');
const near=(w:number)=>{const up=list.map((_,i)=>i),root=(i:number):number=>up[i]===i?i:(up[i]=root(up[i]!));for(let i=0;i<list.length;i++)for(let j=0;j<i;j++){const a=list[i]!,b=list[j]!,r=w*(a.D90+b.D90)/2;if(Math.abs(a.at[0]-b.at[0])<r&&Math.abs(a.at[1]-b.at[1])<r&&Math.hypot(...a.at.map((v:number,k:number)=>v-b.at[k]))<r)up[root(i)]=root(j);}
 const g=new Map<number,typeof list>();list.forEach((x,i)=>{const r=root(i);g.has(r)?g.get(r)!.push(x):g.set(r,[x]);});return[...g.values()];};
let sd=3;const rnd=()=>{sd=(sd*16807)%2147483647;return sd/2147483647;};
const as=(g:typeof list)=>{const Q=g.reduce((a,x)=>a+x.Q,0);if(g.length===1)return{Q,D:g[0]!.D90,n:1,span:0};
 // Each member's light on the sky within r goes as 1 - 2^-(r/r50)^p with its own 50 and 90 %.
 const pts:number[][]=[];for(const x of g){const p=Math.log(Math.log(10)/Math.LN2)/Math.log(Math.max(x.D90/x.D50,1.05));const N=Math.max(20,Math.round(4000*x.Q/Q));for(let i=0;i<N;i++){const r=x.D50/2*(-Math.log2(1-rnd()*.99999))**(1/p),a=6.2832*rnd();pts.push([x.at[0]+r*Math.cos(a),x.at[1]+r*Math.sin(a),x.Q/N]);}}
 let cx=0,cy=0;for(const p of pts){cx+=p[0]!*p[2]!/Q;cy+=p[1]!*p[2]!/Q;}const r=pts.map(p=>[Math.hypot(p[0]!-cx,p[1]!-cy),p[2]!]).sort((a,b)=>a[0]!-b[0]!);let s=0;for(const [d,w] of r){s+=w!;if(s>=.9*Q)return{Q,D:2*d!,n:g.length,span:Math.max(...g.map(x=>x.age))-Math.min(...g.map(x=>x.age))};}return{Q,D:0,n:g.length,span:0};};
const C:[number,number][]=[[1,3],[3,10],[10,30],[30,1e4]];
for(const w of [0,.5,1]){const G=near(w).map(as);console.log(w?`touching: closer than ${w} x (r90 + r90)`:'one by one',G.length);
 for(const [a,b] of C){const v=G.filter(x=>x.Q>=a&&x.Q<b);console.log('  Q49',a,'n',v.length,'D90',s3(v.map(x=>x.D)),'members',s3(v.map(x=>x.n)),'age span',s3(v.map(x=>x.span)));}
 // As Lopez: the brightest regions of a galaxy, 32 of them, light and size.
 const top=[...G].sort((x,y)=>y.Q-x.Q).slice(0,32);console.log('  brightest 32: Q49',s3(top.map(x=>x.Q)),'D90',s3(top.map(x=>x.D)),'members',s3(top.map(x=>x.n)));}
