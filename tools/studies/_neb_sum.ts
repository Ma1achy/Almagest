// Stored sum of the regions against the live sum, in the densest complex and round the brightest region. No clumps: the
// hardest case for cells, since nothing hides a soft edge. argv: out dir
import { writeFileSync, mkdirSync } from 'node:fs';
const P='/src/';const {findScenario}=await import(P+'makers/galaxy/presets') as any;const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural');
const hc=await import(P+'makers/galaxy/scene/hii-clusters') as any,Fr=await import(P+'makers/galaxy/physics/nebular/front') as any,{sceneDust,sceneField}=await import(P+'makers/galaxy/physics/gas/birthplace') as any;
const c=generateProceduralSplats({...findScenario('milky_way')!.params}).structureCtx,pc=1000*c.gas!.kpcPerUnit,mean=hc.discMean(c,c.gas!),field=sceneField(sceneDust(c));
const all=c.hii!.clusters as any[],out=process.argv[2]!;mkdirSync(out,{recursive:true});
const near=(a:any,b:any)=>Math.hypot(...a.centre.map((x:number,i:number)=>x-b.centre[i]))*pc,reach=(b:any)=>2*hc.meanFront(b);
const crowd=all.reduce((x,a)=>{const n=all.filter(b=>near(a,b)<reach(b)).length;return n>x.n?{a,n}:x;},{a:all[0],n:0}).a,big=all.reduce((a,b)=>b.q>a.q?b:a);
const n=48;
for(const [name,mid] of [['crowd',crowd],['big',big]] as any){
 const half=1.6*hc.meanFront(mid),set=all.filter(b=>near(mid,b)<half*1.8+reach(b)).map(x=>{const b=hc.birthGas(x,pc,field,mean),m=Fr.buildFrontMap({q:x.q,ageMyr:Math.max(x.ageMyr,.02),rMax:hc.frontReach(x),spread:hc.sourceSpread(x,pc),dustToGas:10**x.logZ},b.density,n,48);
  const J=m.R.map((R:number,t:number)=>m.absorbed[t]!*m.qH/1e49/(12.566*R**3*Math.max(1e-4,Fr.shellVolume(m.K[t]!,m.w[t]!))));
  return {at:x.centre.map((v:number,i:number)=>(v-mid.centre[i])*pc),m,J,lnR:m.R.map((r:number)=>Math.log(r))};});
 console.log(name,'regions',set.length,'mean front',set[0]&&Math.max(...set.map((s:any)=>s.m.meanR)).toFixed(1),'half',half.toFixed(1));
 // state at a point: [S, G, wall sum, N, W] ; live answers glow and wall
 const at=(p:number[])=>{const L:any[]=[];let S=-1e9;
  for(const s of set as any[]){const o=[p[0]!-s.at[0],p[1]!-s.at[1],p[2]!-s.at[2]],r=Math.max(1e-3,Math.hypot(o[0]!,o[1]!,o[2]!));if(r>3.2*s.m.meanR)continue;
   const [u,v]=Fr.octEncode([o[0]!/r,o[1]!/r,o[2]!/r]),x=u*n-.5,y=v*n-.5,i=Math.floor(x),j=Math.floor(y),f=x-i,g=y-j;
   let R=0,K=0,w=0,J=0,N=0,W=0,cl=0;for(const [a,b,q] of [[0,0,(1-f)*(1-g)],[1,0,f*(1-g)],[0,1,(1-f)*g],[1,1,f*g]] as any){const [ii,jj]=Fr.octWrap(i+a,j+b,n),t=ii+n*jj;R+=q*s.lnR[t];K+=q*s.m.K[t];w+=q*s.m.w[t];J+=q*s.J[t];W+=q*s.m.wall[t];cl+=q*s.m.closed[t];N+=q*s.m.closed[t]*s.m.swept[t]/3.086e18/Math.max(s.m.wall[t],1e-3);}
   R=Math.exp(R);const d=R-r,a=.02*R;S=Math.max(S,d);L.push({d,a,R,K,w,J,N,W:Math.max(W,a),r,cap:2.6*s.m.meanR});}
  const E=(d:number,a:number)=>d<0?.5*Math.exp(Math.max(-60,d/a)):1-.5*Math.exp(-d/a);
  let glow=0,open=1,wall=0,G=0,N=0,W=0,A=0,wt=0;
  for(const q of L){const win=1-Math.min(1,Math.max(0,(q.r/q.cap-.85)/.15)),core=win*q.J*Math.exp(-q.K*Math.max(q.d,0)/q.R)/(1+Math.exp((q.w*q.R-q.r)/(.05*q.R))),e=E(q.d,q.a);
   glow+=core*e;const k=Math.exp(-((S-q.d)/(.25*q.R))),z=q.J*k+1e-12;A+=q.a*z;wt+=z;q.core=core;q.e=e;const rest=Math.max(1e-4,1-win*e);q.rest=rest;open*=rest;q.nw=q.d<0?win*q.N*Math.exp(q.d/q.W):0;}
  if(!L.length)return {glow:0,wall:0,s:[-50,0,0,1,1]};
  A/=wt;const ES=E(S,A);let lw=0;
  for(const q of L){wall+=q.nw/q.rest;const z=Math.exp(Math.max(-60,(q.d-S)/q.W))*(q.N+1e-9);W+=z*q.W;lw+=z;}
  W/=lw;for(const q of L){const far=Math.min(q.d,0)/q.W-Math.min(S,0)/W,win=1-Math.min(1,Math.max(0,(q.r/q.cap-.85)/.15));N+=win*q.N*Math.exp(Math.max(-60,Math.min(20,far)));G+=q.core*(q.d<0&&S<0?Math.exp(Math.max(-60,Math.min(0,q.d/q.a-S/A))):q.e/ES);}return {glow,wall:wall*open,s:[S,G,N,W,A]};};
 const E=(d:number,a:number)=>d<0?.5*Math.exp(Math.max(-60,d/a)):1-.5*Math.exp(-d/a);
 const Z=100,steps=400,pics:any={};
 const march=(read:(p:number[])=>[number,number])=>{const im=new Float32Array(2*Z*Z),h=2*half/steps;for(let y=0;y<Z;y++)for(let x=0;x<Z;x++){let g=0,w=0;for(let k=0;k<steps;k++){const [a,b]=read([(x+.5)/Z*2*half-half,(y+.5)/Z*2*half-half,(k+.5)*h-half]);g+=a*h;w+=b*h;}im[2*(x+Z*y)]=g;im[2*(x+Z*y)+1]=w;}return im;};
 const live=march(p=>{const q=at(p);return [q.glow,q.wall];});writeFileSync(out+'/'+name+'-live.f32',live);
 const minR=hc.meanFront(mid);
 for(const f of [12,24]){const cell=minR/f,M=Math.ceil(2*half/cell)+2,g=new Float32Array(5*M**3);
  for(let k=0;k<M;k++)for(let j=0;j<M;j++)for(let i=0;i<M;i++){const s=at([(i-.5)*cell-half,(j-.5)*cell-half,(k-.5)*cell-half]).s;g.set([s[0]!,Math.log(s[1]!+1e-12),Math.log(s[2]!+1e-9),Math.log(s[3]!),Math.log(s[4]!)],5*(i+M*(j+M*k)));}
  const v=[0,0,0,0,0];
  const im=march(p=>{const x=p.map(q=>(q+half)/cell+.5),i=x.map(q=>Math.min(M-2,Math.floor(q))),t=x.map((q,a)=>q-i[a]!);v.fill(0);for(let c=0;c<8;c++){const a=[c&1,c>>1&1,c>>2],w=(a[0]?t[0]!:1-t[0]!)*(a[1]?t[1]!:1-t[1]!)*(a[2]?t[2]!:1-t[2]!),o=5*(i[0]!+a[0]!+M*(i[1]!+a[1]!+M*(i[2]!+a[2]!)));for(let e=0;e<5;e++)v[e]!+=w*g[o+e]!;}
   const S=v[0]!,W=Math.exp(v[3]!),A=Math.exp(v[4]!),e=E(S,A);return [Math.exp(v[1]!)*e,Math.exp(v[2]!)*(S<0?Math.exp(S/W):0)];});
  writeFileSync(out+'/'+name+'-'+f+'.f32',im);
  for(const ch of [0,1]){let a=0,b=0;const r:number[]=[];const pk=Array.from({length:Z*Z},(_,i)=>live[2*i+ch]!).sort((x,y)=>x-y)[Math.floor(.9*Z*Z)]!;for(let i=0;i<Z*Z;i++){const L=live[2*i+ch]!,Q=im[2*i+ch]!;a+=L;b+=Q;if(L>.05*pk)r.push(Math.abs(Q/L-1));}r.sort((x,y)=>x-y);
   console.log(' ',ch?'walls':'light','cells 1/'+f,M**3*8/1e6|0,'MB at 8 B; total',(b/a).toFixed(3),'pixel error 50/90/99 %',[.5,.9,.99].map(q=>(100*r[Math.floor(q*r.length)]!).toFixed(1)).join(' / '));}
 }
}
