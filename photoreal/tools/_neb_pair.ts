// Old gas, gathered gas and live eddies, the same region from the same side at the same distance: jobs for _neb_capture. argv: out.json root; env N, FROM, W, DIST (pc list), WIDE=1 frames the whole cloud
import { writeFileSync } from 'node:fs';
const P='/src/photometric/';const {findScenario}=await import(P+'presets') as any;const {generateProceduralSplats}=await import(P+'procedural') as any;const {mat3ToQuat}=await import('/src/rosse-core/camera') as any;const Fr=await import(P+'physics/nebular/front') as any;
const base={...findScenario('milky_way')!.params},W=+(process.env.W??1000),jobs:any[]=[],N=+(process.env.N??3),from=+(process.env.FROM??0);
const V:[string,any][]=[['old',{gatheredClouds:false,liveEddies:false,regionHistory:false}],['gas',{gatheredClouds:true,liveEddies:false,regionHistory:false}],['live',{gatheredClouds:true,liveEddies:true,regionHistory:false}],['past',{gatheredClouds:true,liveEddies:true,regionHistory:true}]],use=(process.env.V??'old,gas,live,past').split(',');
const look=(from:number[],to:number[],up=[0,0,1])=>{const f=to.map((x,i)=>x-from[i]!),n=Math.hypot(...f);for(let i=0;i<3;i++)f[i]!/=n;const a=up.reduce((q,x,i)=>q+x*f[i]!,0),u=up.map((x,i)=>x-a*f[i]!),m=Math.hypot(...u);for(let i=0;i<3;i++)u[i]!/=m;const r=[u[1]!*f[2]!-u[2]!*f[1]!,u[2]!*f[0]!-u[0]!*f[2]!,u[0]!*f[1]!-u[1]!*f[0]!];return mat3ToQuat(new Float32Array([...r,...u.map(x=>-x),...f.map(x=>-x)]));};
const scenes=V.filter(v=>use.includes(v[0])).map(([k,p])=>{const c=generateProceduralSplats({...base,...p}).structureCtx;return{k,p,pc:1000*c.gas!.kpcPerUnit,L:c.hii!.clusters as any[]};});
// By list order: the brightest region of every so many complexes, then every third fainter one. Nothing picked by look.
const main=scenes[0]!.L.filter(x=>x.id.endsWith('.0')&&x.ageMyr>.3&&x.ageMyr<8),step=Math.floor(main.length/20);
for(let i=from;i<from+N;i++){const id=process.env.IDS?.split(',')[i]??main[(i*step)%main.length].id;
 const first=scenes[0]!.L.find(x=>x.id===id),R=Fr.spitzer(first.q,100,first.ageMyr),h=id.split('.').reduce((a:number,b:string)=>a*31+ +b,7),t=h%628/100,el=.35,d=[Math.cos(t)*Math.cos(el),Math.sin(t)*Math.cos(el),Math.sin(el)];
 for(const s of scenes){const x=s.L.find((y:any)=>y.id===id);if(!x){console.log(id,'missing in',s.k);continue;}
  const views=[['near',4*R],...(process.env.WIDE?[['wide',Math.max(700,8*R)]]:[])] as [string,number][];
  for(const [n,D] of views){const e=x.centre.map((y:number,j:number)=>y+d[j]!*D/s.pc);jobs.push({preset:'milky_way',params:s.p,root:process.argv[3],width:W,height:W,settle:4000,id:`${String(i).padStart(2,'0')}-${n}-${s.k}`,camera:{mode:'fly',flyPos:e,flyQuat:[...look(e,x.centre)],flyBankRad:0,fovYDeg:50,flyVel:[0,0,0],nearClip:1e-5},shots:process.env.COUNT?undefined:[{id:'n'},{id:'x30',raise:30}],...(process.env.COUNT?{count:1,shots:[{id:'n'}],noSum:1}:{})});}
  if(s===scenes[0]||s===scenes[1])console.log(i,id,s.k,'age',x.ageMyr.toFixed(2),'Q49',(x.q/1e49).toFixed(1),'R law',R.toFixed(0),'cloud',x.gathers?.length??'-','L',x.gather?.reach.toFixed(0)??'-');}}
writeFileSync(process.argv[2]!,JSON.stringify(jobs));console.log(jobs.length,'jobs');
