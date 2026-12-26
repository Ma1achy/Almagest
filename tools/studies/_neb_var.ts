import { writeFileSync } from 'node:fs';
if(process.env.MERGE)(globalThis as any).__merge=process.env.MERGE.split(',').map(Number);const P='/src/';const {findScenario}=await import(P+'makers/galaxy/presets') as any;const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural');
const hc=await import(P+'makers/galaxy/scene/hii-clusters') as any,Fr=await import(P+'makers/galaxy/physics/nebular/front') as any,{sceneDust,sceneField}=await import(P+'makers/galaxy/physics/gas/birthplace') as any,{dustField}=await import(P+'makers/galaxy/physics/dust/field') as any,{sceneShear}=await import(P+'makers/galaxy/physics/dust/scene-shear') as any;
const s=generateProceduralSplats({...findScenario('milky_way')!.params}),c=s.structureCtx,pc=1000*c.gas!.kpcPerUnit,dd=sceneDust(c),turn=sceneShear(c),mean=hc.discMean(c,c.gas!);
const field=sceneField(dd),n=64,out:any[]=[];
const all=c.hii!.clusters,every=Math.max(1,Math.floor(all.length/100));for(const x of all.filter((_:any,i:number)=>i%every===0).slice(0,100)){
 const b=hc.birthGas(x,pc,field,mean),rMax=hc.frontReach(x),m=Fr.buildFrontMap({q:x.q,ageMyr:Math.max(x.ageMyr,.02),rMax,spread:hc.sourceSpread(x,pc),dustToGas:10**x.logZ},b.density,n,56);
 let leak=0,kept=0,closed=0,l2=0,l0=0;const v=[0,0,0],T=[0,0,0,0,0,0];let S=0,W=0;
 for(let t=0;t<n*n;t++){const w=m.solid[t]!,d=Fr.octDecode((t%n+.5)/n,(Math.floor(t/n)+.5)/n),R=m.R[t]!;{const cap=Math.min(2.6*m.meanR,.85*rMax);let a=0,b=0;for(let i=0;i<24;i++){const x=m.w[t]!+(1-m.w[t]!)*(i+.5)/24,e=Math.exp(-m.K[t]!*(1-x))*x*x,u=Math.max(0,Math.min(1,(x*R/cap-.35)/.65));a+=e;b+=e*(1-(1-m.closed[t]!)*u*u*(3-2*u));}kept+=w*m.absorbed[t]!*b/a;}leak+=w*(1-m.absorbed[t]!);closed+=w*m.closed[t]!;const lg=Math.log(R/m.meanR);l0+=w*lg;l2+=w*lg*lg;
  // light of this direction sits near .75 R: moments of the light
  const f=w*m.absorbed[t]!,r=.75*R;S+=f;W+=w*m.w[t]!;for(let a=0;a<3;a++)v[a]!+=f*d[a]!*r;[[0,0],[1,1],[2,2],[0,1],[0,2],[1,2]].forEach(([a,e],i)=>T[i]!+=f*d[a!]!*d[e!]!*r*r);}
 const cx=v.map(a=>a/S),C=T.map((a,i)=>a/S-[cx[0]!*cx[0]!,cx[1]!*cx[1]!,cx[2]!*cx[2]!,cx[0]!*cx[1]!,cx[0]!*cx[2]!,cx[1]!*cx[2]!][i]!);
 // seen from the disc's axis: x, y
 const tr=C[0]!+C[1]!,det=C[0]!*C[1]!-C[3]!**2,disc=Math.sqrt(Math.max(0,tr*tr/4-det)),ax=Math.sqrt(Math.max(0,tr/2-disc)/(tr/2+disc));
 const mix=hc.lineMix(x);
 out.push({id:x.id,q:x.q,age:x.ageMyr,mass:x.massMsun,others:x.others.length,R:m.meanR,qH:m.qH,kept,nII:m.nII,leak,closed,rough:Math.sqrt(l2-l0*l0),axis:ax,ecc:Math.sqrt(1-ax*ax),off:Math.hypot(cx[0]!,cx[1]!)/m.meanR,w:W,o3:mix.o3,n2:mix.n2,f:m.ionised,fit:hc.regionPhotons(x),ratio:m.meanR/Fr.spitzer(x.q,100,Math.max(x.ageMyr,.02)),cloudn:b.density([1,0,0],m.meanR,m.meanR)});
}
writeFileSync(process.argv[2]!,JSON.stringify(out));
const q=(k:string)=>{const v=out.map(o=>o[k]).sort((a,b)=>a-b);return [.05,.25,.5,.75,.95].map(f=>+v[Math.floor(f*v.length)].toPrecision(3)).join(' / ')};
for(const k of ['R','nII','q','age','others','leak','closed','rough','ecc','off','w','o3','n2','ratio'])console.log(k.padEnd(7),q(k));
const f=(g:(o:any)=>boolean)=>out.filter(g).length;
console.log('thick(leak<.1)',f(o=>o.leak<.1),'blister(.1-.45)',f(o=>o.leak>=.1&&o.leak<.45),'thin(>.45)',f(o=>o.leak>=.45),'neD med',out.map(o=>2*o.R*o.nII).sort((a,b)=>a-b)[50]!.toFixed(0),'merged',f(o=>o.others>0));

let F=0,M=0;for(const o of out){F+=o.fit;M+=o.qH*o.kept;}console.log('map/fit',(M/F).toFixed(3));
console.log('scatter',Math.sqrt(out.reduce((a,o)=>a+Math.log(o.qH*o.kept/o.fit)**2,0)/out.length).toFixed(3));
for(const [a,b] of [[0,1],[1,2],[2,3],[3,5],[5,8],[8,30]]){const v=out.filter(o=>o.age>=a!&&o.age<b!);let Q=0,K=0,U=0,L=0;for(const o of v){Q+=o.qH;K+=o.qH*o.kept;U+=o.kept;L+=o.leak}console.log('age',a,b,v.length,'esc(Q-wt)',(1-K/Q).toFixed(3),'esc(mean)',(1-U/v.length).toFixed(3),'old leak',(L/v.length).toFixed(3));}
for(const [a,b] of [[0,10],[10,30],[30,100],[100,1e4]]){const v=out.filter(o=>o.q/1e49>=a!&&o.q/1e49<b!);let Q=0,K=0;for(const o of v){Q+=o.q;K+=o.qH;}console.log('Q49',a,b,v.length,'dust left',(K/Q).toFixed(3));}

const own=(x:any)=>x;void own;const lr=out.map(o=>Math.log(o.ratio)).sort((a,b)=>a-b);console.log('front over even-gas law: q-weighted',(out.reduce((a,o)=>a+o.q*o.ratio,0)/out.reduce((a,o)=>a+o.q,0)).toFixed(2),'median',Math.exp(lr[lr.length>>1]!).toFixed(2));
for(const [a,b] of [[0,1],[1,3],[3,10],[10,30],[30,100],[100,1e4]]){const v=out.filter(o=>o.q/1e49>=a!&&o.q/1e49<b!).map(o=>o.ratio).sort((x,y)=>x-y);if(v.length)console.log('ratio Q49',a,b,v.length,v[v.length>>1]!.toFixed(2),'leak',(out.filter(o=>o.q/1e49>=a!&&o.q/1e49<b!).reduce((s,o)=>s+o.leak,0)/v.length).toFixed(2));}
