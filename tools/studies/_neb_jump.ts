const P='/src/';const {generateProceduralSplats,PRESETS}=await import(P+'makers/galaxy/procedural') as any;const {CameraStarfieldRefiner}=await import(P+'makers/galaxy/subsystems/camera-starfield') as any;
const p={...PRESETS.edge_on,stellarMixing:1};
const layer=(s:number)=>{const d=generateProceduralSplats({...p,thick:p.thick+.004*s,warpAngleDeg:18+s,warpStrength:.48+.01*s});return {b:new CameraStarfieldRefiner().setModel('edge',d.structureCtx,d.resolvedStarLum1e6LsunR).baseStars,h:d.structureCtx.hii.clusters};};
const a=layer(0),b=layer(.25),c=layer(1);let T=[0,0],rest=[0,0],jumps:any[]=[];const n=a.b.length/16;
for(let i=0;i<n;i++){const o=16*i;if(Math.hypot(a.b[o],a.b[o+1])<=1.65)continue;const d=[b.b[o+2]-a.b[o+2],c.b[o+2]-a.b[o+2]].map(Math.abs) as number[];T[0]!+=d[0]!;T[1]!+=d[1]!;
 if(Math.abs(d[0]!-.25*d[1]!)>.002)jumps.push([i,d[0]!.toFixed(4),d[1]!.toFixed(4)]);else{rest[0]!+=d[0]!;rest[1]!+=d[1]!;}}
console.log('stars',n,'ratio',T[0]!/T[1]!,'jumped',jumps.length,'rest ratio',rest[0]!/rest[1]!,JSON.stringify(jumps.slice(0,20)));
for(const x of [b,c]){const m=new Map(a.h.map((q:any)=>[q.id,q]));let k=0,far=0;for(const q of x.h){const r=m.get(q.id) as any;if(!r)continue;k++;const d=Math.hypot(...q.centre.map((v:number,i:number)=>v-r.centre[i]));if(d>.01)far++;}console.log('regions',x.h.length,'same id',k,'moved > .01',far);}
