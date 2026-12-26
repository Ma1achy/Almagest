import { writeFileSync } from 'node:fs';
const P='/src/';
const {findScenario}=await import(P+'makers/galaxy/presets') as any;const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural');
const {spitzer}=await import(P+'makers/galaxy/physics/nebular/front');const {mat3ToQuat}=await import('/src/core/'+(process.env.Q3??'camera')) as any;const M=await import(P+'makers/galaxy/milky-way');
const sc=process.env.SC??'milky_way';const s=generateProceduralSplats({...findScenario(sc)!.params});const c=s.structureCtx,pc=1000*c.gas!.kpcPerUnit;
const L=c.hii!.clusters;console.log(sc,L.length);
const look=(from:number[],to:number[],up=[0,0,1])=>{const f=to.map((x,i)=>x-from[i]!),n=Math.hypot(...f);for(let i=0;i<3;i++)f[i]!/=n;const a=up.reduce((q,x,i)=>q+x*f[i]!,0),u=up.map((x,i)=>x-a*f[i]!),m=Math.hypot(...u);for(let i=0;i<3;i++)u[i]!/=m;
 const r=[u[1]!*f[2]!-u[2]!*f[1]!,u[2]!*f[0]!-u[0]!*f[2]!,u[0]!*f[1]!-u[1]!*f[0]!];return mat3ToQuat(new Float32Array([...r,...u.map(x=>-x),...f.map(x=>-x)]));};
const hc=await import(P+'makers/galaxy/scene/hii-clusters') as any,Fr=await import(P+'makers/galaxy/physics/nebular/front') as any,{sceneDust,sceneField}=await import(P+'makers/galaxy/physics/gas/birthplace') as any,{dustField}=await import(P+'makers/galaxy/physics/dust/field') as any;
const dd=sceneDust(c),turn=(dd as any).turn,mean=hc.discMean(c,c.gas!),field=sceneField(dd);
const trueR=(x:any)=>{const b=hc.birthGas(x,pc,field,mean);return Fr.buildFrontMap({q:x.q,ageMyr:x.ageMyr,rMax:hc.frontReach(x),dustToGas:10**x.logZ},b.density,32,48).meanR;};
// how dense the drawn field is where young clusters are
const fv=(lo:number,hi:number)=>{const a=L.filter((x:any)=>x.ageMyr>=lo&&x.ageMyr<hi).map((x:any)=>field(x.centre,2/pc)).sort((x:number,y:number)=>x-y);return a.length?[.1,.25,.5,.75,.9].map(q=>a[Math.floor(q*a.length)].toFixed(2)).join('/')+' N'+a.length:'';};
for(const [a,b] of [[0,2],[2,5],[5,12]])console.log('field at clusters',a,b,fv(a!,b!));
const k=c.gas!.kpcPerUnit,W=1600,H=1000;
const job=(id:string,e:number[],t:number[],fov:number)=>({id,preset:sc,width:W,height:H,camera:{mode:'fly',flyPos:e,flyQuat:[...look(e,t)],flyBankRad:0,fovYDeg:fov,flyVel:[0,0,0],nearClip:1e-5}});
const jobs:any[]=[];
// Zoom target, by rule: the brightest region under 3 Myr. One direction for every frame: 40 deg from the disc's axis.
const T=[...L].filter((x:any)=>x.ageMyr<3).sort((a:any,b:any)=>b.q-a.q)[0],R=trueR(T),el=50*Math.PI/180,az=.6;
const d=[Math.cos(az)*Math.cos(el),Math.sin(az)*Math.cos(el),Math.sin(el)];
console.log('zoom to',T.id,'Q',T.q.toExponential(2),'age',T.ageMyr.toFixed(2),'R',R.toFixed(1),'kpc from centre',(Math.hypot(...T.centre)*k).toFixed(2),'others',T.others.length);
const at=(D:number,t:number[])=>t.map((x,i)=>x+d[i]!*D/pc);
const zero=[0,0,0];
([['1-galaxy',42000,zero],['2-arm',7000,T.centre],['3-complex',1100,T.centre],['4-nebula',5*R,T.centre]] as any).forEach(([n,D,t]:any)=>jobs.push(job('zoom-'+n,at(D,t),t,40)));
// The edge: the wall on the side of the picture where the field is densest, from 1.6 R.
{const n=36,u=[-Math.sin(az),Math.cos(az),0],v=[d[1]*u[2]!-d[2]!*u[1]!,d[2]!*u[0]!-d[0]*u[2]!,d[0]*u[1]!-d[1]*u[0]!];let best=-1,q:any;
 for(let i=0;i<n;i++){const a=2*Math.PI*i/n,p=T.centre.map((x:number,j:number)=>x+(Math.cos(a)*u[j]!+Math.sin(a)*v[j]!)*R/pc),f=field(p,.2*R/pc);if(f>best){best=f;q=p;}}
 jobs.push(job('zoom-5-edge',at(1.7*R,q),q,40));}
console.log(jobs.map(j=>j.id).join(' '));
writeFileSync(process.argv[2]!,JSON.stringify(jobs,null,1));
if(sc==='milky_way'){
 const {spiralArmAngleAtR,evalSpiralKinematics}=await import(P+'makers/galaxy/subsystems/galaxy-field') as any;
 const arm=(j:number,r:number)=>{const a=spiralArmAngleAtR(c,j,r,evalSpiralKinematics(c,r).dustPhaseRad);return [r*Math.cos(a),r*Math.sin(a),0];};
 const wide:any[]=[];
 // Rule: 120 pc above the ridge of the first arm at 6 kpc; along it, across it inward, across it outward.
 const p=arm(0,6/k),q=arm(0,6.05/k),tg=[q[0]!-p[0]!,q[1]!-p[1]!,0],tn=Math.hypot(...tg),u=tg.map(x=>x/tn),eye=[p[0]!,p[1]!,120/pc],rad=p.map(x=>x/Math.hypot(...p));
 // Across from 900 pc off the ridge, so that the arm lies ahead.
 const inn=eye.map((x,i)=>x-rad[i]!*900/pc),outw=eye.map((x,i)=>x+rad[i]!*900/pc),to=(e:number[],v:number[],dz:number)=>e.map((x,i)=>x+v[i]!*1000/pc+(i===2?dz/pc:0));
 wide.push(job('wide-along',eye,to(eye,u,-90),60),job('wide-across-out',inn,to(inn,rad,-90),60),job('wide-across-in',outw,to(outw,rad.map(x=>-x),-90),60));
 const S=M.SUN_POSITION as number[];let best=1e9,at2:any;for(let j=0;j<c.arms.length;j++)for(let r=5;r<12;r+=.05){const a=arm(j,r/k),D=Math.hypot(a[0]!-S[0]!,a[1]!-S[1]!)*k;if(D<best){best=D;at2=a;}}
 console.log('sun',S.map(x=>(x*k).toFixed(3)),'nearest arm kpc',best.toFixed(2),'at R',(Math.hypot(...at2)*k).toFixed(2));
 wide.push(job('sun-centre',[...S],[0,0,0],60),job('sun-arm',[...S],[at2[0],at2[1],S[2]!],60));
 // Seams: the widest-reaching region within 3 kpc of 6 kpc out, seen along the plane from 1.5, 4 and 10 of its reach.
 const big=[...L].filter((x:any)=>x.cloudGas).sort((a:any,b:any)=>hc.frontReach(b)-hc.frontReach(a))[0],rr=1.2*hc.frontReach(big);console.log('seam region',big.id,'reach',rr.toFixed(0),'age',big.ageMyr.toFixed(1));
 for(const [n,m] of [['near',1.5],['mid',4],['far',10]] as any)wide.push(job('seam-'+n,big.centre.map((x:number,i:number)=>x+[.8,.55,.24][i]!*m*rr/pc),big.centre,60));
 writeFileSync(process.argv[2]!.replace('.json','-wide.json'),JSON.stringify(wide,null,1));
}
