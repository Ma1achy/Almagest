import { writeFileSync } from 'node:fs';
const P='/src/';
const {findScenario}=await import(P+'makers/galaxy/presets') as any;const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural');
const {spitzer}=await import(P+'makers/galaxy/physics/nebular/front');const {mat3ToQuat}=await import('/src/core/'+(process.env.Q3??'camera')) as any;const M=await import(P+'makers/galaxy/milky-way');
const sc=process.env.SC??'milky_way';const s=generateProceduralSplats({...findScenario(sc)!.params});const c=s.structureCtx,pc=1000*c.gas!.kpcPerUnit;
const L=c.hii!.clusters;console.log(sc,L.length);
const look=(from:number[],to:number[],up=[0,0,1])=>{const f=to.map((x,i)=>x-from[i]!),n=Math.hypot(...f);for(let i=0;i<3;i++)f[i]!/=n;const a=up.reduce((q,x,i)=>q+x*f[i]!,0),u=up.map((x,i)=>x-a*f[i]!),m=Math.hypot(...u);for(let i=0;i<3;i++)u[i]!/=m;
 const r=[u[1]!*f[2]!-u[2]!*f[1]!,u[2]!*f[0]!-u[0]!*f[2]!,u[0]!*f[1]!-u[1]!*f[0]!];return mat3ToQuat(new Float32Array([...r,...u.map(x=>-x),...f.map(x=>-x)]));};
const hc=await import(P+'makers/galaxy/scene/hii-clusters') as any,Fr=await import(P+'makers/galaxy/physics/nebular/front') as any,{sceneDust}=await import(P+'makers/galaxy/physics/gas/birthplace') as any,{dustField}=await import(P+'makers/galaxy/physics/dust/field') as any;
const dd=sceneDust(c),mean=hc.discMean(c,c.gas!);
const trueR=(x:any)=>{const b=hc.birthGas(x,pc,(p:any,w:number)=>dustField(dd,null,p,w),mean);return Fr.buildFrontMap({q:x.q,ageMyr:x.ageMyr,rMax:Math.max(8*x.sigmaPc,2.5*x.cloudPc,30),dustToGas:10**x.logZ},b.density,32,48).meanR;};
const jobs:any[]=[];const W=+(process.env.W??1000),H=+(process.env.H??1000),dpr=+(process.env.DPR??1),settle=+(process.env.SETTLE??6000);
const base={preset:sc,width:W,height:H,dpr,settle};
const ids=(process.env.IDS??'').split(',').filter(Boolean);const list=ids.length?L.filter((x:any)=>ids.includes(x.id)):L.filter((_:any,i:number)=>i%Math.floor(L.length/+(process.env.N??3))===0);
for(const x of list){const R=trueR(x);for(const k of (process.env.K??'3').split(',').map(Number)){const h=x.id.split('.').reduce((a:number,b:string)=>a*31+ +b,7),t=h%628/100,el=.35;const d=[Math.cos(t)*Math.cos(el),Math.sin(t)*Math.cos(el),Math.sin(el)];
 const e=x.centre.map((y:number,i:number)=>y+d[i]!*k*R/pc);console.log(x.id,'R',R.toFixed(1),'age',x.ageMyr.toFixed(2),'Q',x.q.toExponential(1),'d pc',(k*R).toFixed(0));
 jobs.push({...base,id:`${sc}-${x.id}-${k}R`,camera:{mode:'fly',flyPos:e,flyQuat:[...look(e,x.centre)],flyBankRad:0,fovYDeg:+(process.env.FOV??50),flyVel:[0,0,0],nearClip:1e-5}});}}
writeFileSync(process.argv[2]??process.env.OUT!,JSON.stringify(jobs,null,1));
if(process.env.BANDS){for(const j of jobs)j.bands=process.env.BANDS.split(',').map(x=>({um:+x,width:.001}));writeFileSync(process.argv[2]??process.env.OUT!,JSON.stringify(jobs,null,1));}
if(process.env.SURVEY){for(const j of jobs)j.survey=process.env.SURVEY;writeFileSync(process.argv[2]??process.env.OUT!,JSON.stringify(jobs,null,1));}
