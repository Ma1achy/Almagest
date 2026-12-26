// The regions measured the way catalogues are: light on the sky, not the map's own front. argv: out.json
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';const T0=Date.now(),file=process.argv[2]!+'l',done=new Set(existsSync(file)?readFileSync(file,'utf8').trim().split('\n').map(l=>JSON.parse(l).id):[]);
const P='/src/';const {findScenario}=await import(P+'makers/galaxy/presets') as any;const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural');
const hc=await import(P+'makers/galaxy/scene/hii-clusters') as any,Fr=await import(P+'makers/galaxy/physics/nebular/front') as any,{sceneDust,sceneField}=await import(P+'makers/galaxy/physics/gas/birthplace') as any;
const s=generateProceduralSplats({...findScenario('milky_way')!.params,gatheredClouds:process.env.GATHER!=='0',regionHistory:process.env.PAST!=='0'}),c=s.structureCtx,pc=1000*c.gas!.kpcPerUnit,dd=sceneDust(c),mean=hc.discMean(c,c.gas!),field=sceneField(dd);
const A=2.59e-13,PC=3.0857e18,n=+(process.env.DIRS||48),out:any[]=[],all=c.hii!.clusters;
// one in k of all, and every bright one on top (weight says how many each stands for)
const want=+(process.env.FAINT||80),every=Math.max(1,Math.floor(all.length/want));
const pick=process.env.ALL?all.filter((x:any)=>x.q>=1e49*+process.env.ALL!).map((x:any)=>({x,w:1})):all.map((x:any,i:number)=>({x,w:i%every===0?every:0})).filter((p:any)=>p.w||(p.x.q>1e50)).map((p:any)=>p.x.q>1e50?{...p,w:1}:p);
const off=process.env.PUSH==='0';
let left=0;for(const {x,w} of pick){if(done.has(x.id)||(process.env.FAINT&&x.q>1e50))continue;if(Date.now()-T0>480e3){left++;continue;}
 const age=Math.max(x.ageMyr,.02),b=hc.birthGas(x,pc,field,mean),rMax=hc.frontReach(x);
 const m=Fr.buildFrontMap({q:x.q,...hc.frontAge(x),rMax,spread:hc.sourceSpread(x,pc),dustToGas:10**x.logZ,...(off?{force:0}:{})},b.density,n,+(process.env.SHELLS||56));
 const cap=Math.min(2.6*m.meanR,.85*rMax),J0=3*m.qH/(4*Math.PI*A*PC**3);
 const amp=m.R.map((R:number,t:number)=>m.absorbed[t]!/(3*Fr.shellVolume(m.K[t]!,m.w[t]!)*R**3)*J0); // n^2 at the front
 let far=0;for(let t=0;t<n*n;t++)far=Math.max(far,Math.min(cap,m.R[t]!));
 const n2=(d:number[],r:number)=>{const [u,v]=Fr.octEncode(d),t=Math.min(n-1,Math.floor(u*n))+n*Math.min(n-1,Math.floor(v*n)),R=m.R[t]!;
  if(r>R||r<m.w[t]!*R)return 0;const a=Math.min(1,Math.max(0,(r/cap-.35)/.65)),open=1-(1-m.closed[t]!)*a*a*(3-2*a);return amp[t]!*Math.exp(-m.K[t]!*(1-r/R))*open;};
 // three sides, averaged after measuring
 const S=+(process.env.PIX||72),h=2*far/S,acc:any={};const add=(k:string,v:number)=>{acc[k]=(acc[k]??0)+v/3;};
 for(let ax=0;ax<3;ax++){
  const im=new Float64Array(S*S);let F=0,cx=0,cy=0;
  for(let j=0;j<S;j++)for(let i=0;i<S;i++){const X=(i+.5)*h-far,Y=(j+.5)*h-far;let e=0;
   for(let k=0;k<S;k++){const Z=(k+.5)*h-far,r=Math.hypot(X,Y,Z);if(r>far)continue;const q=[X/r,Y/r,Z/r];e+=n2([q[ax]!,q[(ax+1)%3]!,q[(ax+2)%3]!],r)*h;}
   im[i+S*j]=e;F+=e;cx+=e*X;cy+=e*Y;}
  cx/=F;cy/=F;
  const px=Array.from({length:S*S},(_,p)=>({r:Math.hypot((p%S+.5)*h-far-cx,(Math.floor(p/S)+.5)*h-far-cy),e:im[p]!})).sort((a,b)=>a.r-b.r);
  let g=0,r50=0,r90=0,em50=0;for(let i=0;i<px.length;i++){g+=px[i]!.e;if(!r50&&g>=.5*F){r50=px[i]!.r;em50=g/(i+1);}if(!r90&&g>=.9*F){r90=px[i]!.r;break;}}
  add('D50',2*r50);add('D90',2*r90);add('EM50',em50);
  for(const T of [20,100,1000])add('E'+T,2*h*Math.sqrt(im.reduce((a:number,e:number)=>a+(e>T?1:0),0)/Math.PI));
  add('kept',F*h*h*A*PC**3/m.qH);
 }
 const g:any={};for(const R of [5,10,20]){let G=0,V=0;for(let i=0;i<400;i++){const z=1-2*(i%20+.5)/20,f=2.399963*i,r=R*Math.cbrt((Math.floor(i/20)+.5)/20),q=Math.sqrt(1-z*z);G+=b.density([q*Math.cos(f),q*Math.sin(f),z],r,R/5);V++;}g['n'+R]=G/V;}
 const q90=.9*acc.kept*m.qH,rms=(q:number,D:number)=>Math.sqrt(q*6/(Math.PI*A*(D*PC)**3));
 out.push({id:x.id,w,q:x.q,qH:m.qH,age,mass:x.massMsun,merged:x.others.length,R:m.meanR,...acc,n90:rms(q90,acc.D90),nG:rms(acc.kept*m.qH,1.471*acc.D50),...g,nPeak:x.nPeak,sigma:x.sigmaPc,clump:x.massMsun/.2,cloud:x.cloudPc,even:Fr.spitzer(x.q,100,age),spread:hc.sourceSpread(x,pc)});appendFileSync(file,JSON.stringify(out.at(-1))+'\n');
}
if(!left)writeFileSync(process.argv[2]!,'['+readFileSync(file,'utf8').trim().split('\n').join(',')+']');console.log(all.length,'regions,',pick.length,'picked,',left,'left');
