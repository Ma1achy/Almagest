import { writeFileSync } from 'node:fs';
const P='/src/';
const {buildGalaxyStructureContext,evalYoungMidplaneZ}=await import(P+'makers/galaxy/subsystems/galaxy-field');
const {findScenario}=await import(P+'makers/galaxy/presets');
const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural');
const {hiiClusters,birthGas}=await import(P+'makers/galaxy/scene/hii-clusters');
const F=await import(P+'makers/galaxy/physics/nebular/front'); const H=await import(P+'kinds/nebula/hii-map'); const S=await import(P+'makers/galaxy/physics/nebular/stir');
const {vtDustField}=await import(P+'engine/volume/fill-tables');
const {dustField}=await import(P+'makers/galaxy/physics/dust/field');
const {verticalAt}=await import(P+'makers/galaxy/physics/gas/vertical');
const id=process.env.SC??'milky_way',params=findScenario(id)!.params;
const d=generateProceduralSplats(params,{obRootDonorSceneRevision:'x'}).obRootDonors!; const ctx=buildGalaxyStructureContext(params),gas=ctx.gas!;
const pop=hiiClusters(gas,(await import(P+'makers/galaxy/physics/gas/birthplace')).sceneDust(ctx),d); const u=1000*gas.kpcPerUnit;
const f=vtDustField(ctx,{},true), dp={topPeriod:f[0]!,ratio:f[1]!,shear:f[2]!,vertical:f[3]!,strength:f[4]!,core:f[5]!,regime:1,phase:[f[8]!,f[9]!,f[10]!] as any};
const field=(p:any,w:number)=>dustField(dp,null,p,w);
const mean=(p:any)=>{const r=Math.hypot(p[0],p[1])*gas.kpcPerUnit,ph=Math.atan2(p[1],p[0]),v=verticalAt(gas.tables.vertical,r),z=(p[2]-evalYoungMidplaneZ(ctx,r/gas.kpcPerUnit,ph))*u;
 const g=(s:number,h:number)=>s/(Math.sqrt(2*Math.PI)*h)*Math.exp(-.5*(z/h)**2);
 return (g(gas.sigma('H2',r,ph),v.H2.rms)+g(gas.sigma('HI',r,ph),v.HI.rms))/F.MSUN_PC3_PER_H;};
const pick=process.env.PICK?process.env.PICK.split(','):null;
let list=pop.clusters.filter((c:any)=>c.q>1e49); if(pick)list=list.filter((c:any)=>pick.includes(c.id)); else {const st=Math.floor(list.length/+(process.env.N??24));list=list.filter((_:any,i:number)=>i%st===0);}
const n=+(process.env.MAP??32),steps=+(process.env.STEPS??48);
const tile=S.stirTile(1.33);
const rows:any[]=[];
for(const c of list){
 const T=performance.now();const b=birthGas(c,u,field,mean);const rMax=Math.max(8*c.sigmaPc,2.5*c.cloudPc,30);
 const m=F.buildFrontMap({q:c.q,ageMyr:c.ageMyr,rMax,dustToGas:10**c.logZ},b.density,n,steps);
 const ms=performance.now()-T;const sum=(a:any)=>a.reduce((s:number,x:number,i:number)=>s+x*m.solid[i],0);
 const share=sum(m.absorbed),cl=sum(m.closed);let pil=0;const lr=Array.from(m.R,(x:any)=>Math.log(x));
 const seen=new Uint8Array(n*n);const low=(t:number)=>{let s=0,k=0;const i=t%n,j=(t/n)|0;const w=Math.round(n/11);for(let a=-w;a<=w;a+=Math.ceil(w/3))for(let e=-w;e<=w;e+=Math.ceil(w/3)){const [x,y]=F.octWrap(i+a,j+e,n);s+=lr[x+n*y]!;k++;}return m.closed[t]&&lr[t]!<s/k+Math.log(.6);};
 for(let t=0;t<n*n;t++){if(seen[t]||!low(t))continue;pil++;const q=[t];seen[t]=1;while(q.length){const a=q.pop()!;for(const [x,y] of [[1,0],[-1,0],[0,1],[0,-1]]){const [i,j]=F.octWrap(a%n+x!,((a/n)|0)+y!,n);const b=i+n*j;if(!seen[b]&&low(b)){seen[b]=1;q.push(b);}}}}
 const r={id:c.id,giant:+c.cloudPc.toFixed(0),M:+c.massMsun.toPrecision(2),age:+c.ageMyr.toFixed(2),Q:c.q.toExponential(1),n:Math.round(c.nPeak),sig:+c.sigmaPc.toFixed(1),R:+m.meanR.toFixed(1),closed:+cl.toFixed(2),used:+share.toFixed(2),fH:+m.ionised.toFixed(2),nII:+m.nII.toFixed(0),nD:Math.round(m.nII*2*m.meanR),pil,w:+sum(m.w).toFixed(2),ms:Math.round(ms)};
 rows.push(r);
 if(!process.env.IMG)continue;
 const map=H.packFrontMap(m),L=S.stirLength(m.meanR),period=S.STIR_CYCLES*L,push=S.stirPush(L),sg=S.clumpSigma(L);
 const ph=[.37,.11,.73];const rd=(p:any)=>S.readTile(tile,[p[0]/period+ph[0]!,p[1]/period+ph[1]!,p[2]/period+ph[2]!]);
 const st=process.env.NOSTIR?null:(p:any)=>{const a=rd(p),b=S.readTile(tile,[p[0]*8/period+.2,p[1]*8/period+.6,p[2]*8/period+.4]);return [0,1,2].map(i=>push*(a[i]!+b[i]!*8**-1.5));};
 const g={map,stir:st,clump:(p:any)=>Math.exp(sg*rd(p)[3]!-sg*sg/2)};
 const px=+(process.env.PX??220),W=+(process.env.W??2.6)*m.meanR,ps=2*W/px;const im=new Float64Array(px*px*7);let kn=0;
 const ax=[Math.SQRT1_2,0,-Math.SQRT1_2],U=[0,1,0],V=[Math.SQRT1_2,0,Math.SQRT1_2];
 let light=0;
 for(let y=0;y<px;y++)for(let x=0;x<px;x++){const X=(x+.5)*ps-W,Y=W-(y+.5)*ps;const o=[0,1,2].map(i=>U[i]!*X+V[i]!*Y-ax[i]!*50*W);
  const wk=H.walkHii(g,o,ax,0,1e9,()=>ps,+(process.env.ACC??.7),+(process.env.MINS??0)*m.meanR);kn+=wk.knots;let N=0;const o7=7*(y*px+x);
  const dust=(N:number,k:number)=>Math.exp(-k*N/1.87e21*10**c.logZ);
  for(const q of wk.pieces){const mid=.5*(q.t0+q.t1),dt=q.t1-q.t0;const p=[0,1,2].map(i=>o[i]!+mid*ax[i]!);const r=Math.hypot(...p);
   let col=q.swept; const fr=q.front<0?(q.glow>0?0:1):.5;
   if(fr>0&&r>0){col+=fr*b.density(p.map(z=>z/r) as any,r,Math.max(ps,dt*.5))*dt*3.0857e18;}
   const s=.5*(q.sA+q.sB);const gl=q.glow;light+=gl;const half=col/2;
   const o3=1/(1+Math.exp((.6-s)/.08)),s2=Math.exp(-s/.12);
   im[o7]+=gl*dust(N+half,.8);im[o7+1]+=gl*o3*dust(N+half,1.1);im[o7+2]+=gl*s2*dust(N+half,.78);
   im[o7+3]+=col/Math.max(r,.3)**2*(q.glow>0&&q.front<0?0:1);N+=col;}
  im[o7+4]=N;im[o7+5]=wk.knots;}
 Object.assign(r,{knots:+(kn/px/px).toFixed(1),'light/used':+(light*ps*ps/(share*m.qH)).toFixed(3)});
 writeFileSync(process.env.IMG+'/'+c.id+(process.env.TAG??'')+'.f32',new Uint8Array(new Float32Array(im.map((x,i)=>i%7===5?x:x/m.qH)).buffer));
}
console.log(id,'regions',pop.clusters.length,'smooth share',(pop.smoothQ/pop.q).toFixed(2));console.table(rows);
const md=(k:string)=>{const a=rows.map(r=>r[k]).sort((x,y)=>x-y);return a[a.length>>1];};console.log('median nD',md('nD'),'closed',md('closed'),'used',md('used'),'pil',md('pil'),'R',md('R'));
for(const [a,b] of [[0,.7],[.7,1.5],[1.5,3],[3,9]]){const s=rows.filter(r=>r.age>=a!&&r.age<b!);if(s.length)console.log('age',a,b,'N',s.length,'escaping',(1-s.reduce((x,r)=>x+r.used,0)/s.length).toFixed(2),'closed',(s.reduce((x,r)=>x+r.closed,0)/s.length).toFixed(2));}
