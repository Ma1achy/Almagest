// Clouds gathered from the scene's own gas: mass kept, density against the size relation, time. argv: number of complexes
const P='/src/';const {findScenario}=await import(P+'makers/galaxy/presets') as any;const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural');
const hc=await import(P+'makers/galaxy/scene/hii-clusters') as any,Fr=await import(P+'makers/galaxy/physics/nebular/front') as any,{sceneDust,sceneField}=await import(P+'makers/galaxy/physics/gas/birthplace') as any,Ga=await import(P+'makers/galaxy/physics/gas/gather') as any;
const c=generateProceduralSplats({...findScenario('milky_way')!.params}).structureCtx,pc=1000*c.gas!.kpcPerUnit,dust=sceneDust(c),lay=hc.discLayers(c.gas!,dust.plane),mean=lay.mean,press=lay.pressure,field=sceneField(dust);
const all=c.hii!.clusters as any[],most=+(process.argv[2]??40),hosts=all.filter(x=>x.gather),pick=hosts.filter((_,i)=>i%Math.max(1,Math.floor(hosts.length/most))===0).slice(0,most);
const q=(a:number[],p:number)=>{a=[...a].sort((x,y)=>x-y);return a[Math.floor(p*(a.length-1))]!;},s3=(a:number[])=>[.16,.5,.84].map(p=>q(a,p).toPrecision(3)).join('/');
console.log('complexes',hosts.length,'measured',pick.length);
const rows:any[]=[];let t=0;
const n=(p:number[],w:number)=>mean(p)*field(p,w),o=new Float64Array(5);
const clouds=hosts.map(x=>x.gather).filter((g:any)=>g.pull>0);console.log("clouds with pull",clouds.length,"of",hosts.length);
for(const h of pick){const g=h.gather,site=g.at,t0=performance.now();
 Ga.gather(site,g.mass,press(site),pc,n);t+=performance.now()-t0;
 const now=(p:number[],w:number)=>{const q=Ga.drawnGas([g],p,pc);return q.dense*mean(q.from)*field(q.from,w,q.drawn);};
 const inside=(R:number,f:any,K=400,c=site,w=.15*R)=>{let m=0;for(let i=0;i<K;i++){const r=Math.cbrt((i+.5)/K)*R/pc,z=1-2*((i*.6180339+.3)%1),a=2*Math.PI*((i*.4142135)%1),s=Math.sqrt(1-z*z)*r;m+=f([c[0]+s*Math.cos(a),c[1]+s*Math.sin(a),c[2]+z*r],w/pc);}return m/K;};
 // Shells in radius, the same directions in each: gas inside 1.05 of the reach before and after.
 const shells=(f:any,w:number)=>{let m=0;const N=90,D=700,R=1.05*g.reach;for(let i=0;i<N;i++){const a=R*(i/N)**2,b=R*((i+1)/N)**2,r=Math.sqrt((a*a+a*b+b*b)/3)/pc;let s=0;for(let k=0;k<D;k++){const z=1-2*(k+.5)/D,p=k*2.399963,u=Math.sqrt(1-z*z)*r;s+=f([site[0]+u*Math.cos(p),site[1]+u*Math.sin(p),site[2]+z*r],w/pc);}m+=s/D*(b**3-a**3);}return m;};
 const same=(p:number[],w:number)=>{const q=Ga.drawnGas([g],p,pc);return q.dense*mean(q.from)*field(q.from,w,q.drawn);};
 const keep=g.pull?shells(same,.1*g.reach)/shells(n,.1*g.reach):1;
 rows.push({q:h.q/1e49,m:g.mass,P:press(site),S:g.column,R:g.radius,F:g.from,L:g.reach,A:g.pull,keep,n0:[5,10,20].map(R=>inside(R,n)),n1:[5,10,20].map(R=>inside(R,now)),nR:inside(g.radius,now)/(g.mass/Fr.MSUN_PC3_PER_H/(4/3*Math.PI*g.radius**3))});}
// Every cloud together: the gas inside all of their windows, points falling as 1/r^2 round each, weighted by that mixture.
{const near=(g:any)=>clouds.filter((x:any)=>Math.hypot(...x.at.map((v:number,k:number)=>v-g.at[k]))*pc<x.reach+g.reach).length,N=clouds.length;let seed=7;const rnd=()=>{seed=(seed+0x6D2B79F5)|0;let q=Math.imul(seed^seed>>>15,1|seed);q=q+Math.imul(q^q>>>7,61|q)^q;return((q^q>>>14)>>>0)/4294967296;};
 const M=+(process.argv[3]??200000),cloudGas=new Float64Array(8);let weight=clouds.map((x:any)=>x.reach**2);const all0=weight.reduce((x:number,y:number)=>x+y,0);weight=weight.map((x:number)=>x/all0);const cum:number[]=[];let s=0;for(const x of weight)cum.push(s+=x);
 for(let i=0;i<M;i++){const z=1-2*rnd(),f=6.2831853*rnd(),e=Math.sqrt(1-z*z),v0=rnd()*s,x=clouds[Math.max(0,cum.findIndex(q=>q>=v0))],r=x.reach*rnd()/pc,p=[x.at[0]+r*e*Math.cos(f),x.at[1]+r*e*Math.sin(f),x.at[2]+r*z];
  let pdf=0;for(let j=0;j<N;j++){const y=clouds[j],d=Math.max(1e-3,Math.hypot(p[0]!-y.at[0],p[1]!-y.at[1],p[2]!-y.at[2])*pc);if(d<y.reach)pdf+=weight[j]/(4*Math.PI*d*d*y.reach);}
  const D=Ga.drawnGas(clouds,p,pc),q=D.from,k=D.dense/pdf;
  const w=20/pc,m0=mean(p)/pdf,m1=k*mean(q),n0=n(p,w)/pdf,n1=k*mean(q)*field(q,w,D.drawn);[m0,m1,(m1-m0)**2,n0,n1,(n1-n0)**2].forEach((v,j)=>cloudGas[j]!+=v);}
 const [a,b,c1,d,e1,f1]=cloudGas as any;
 console.log('all clouds, most meeting one',Math.max(...clouds.map(near)),'gas after/before: smooth disc',(b/a).toFixed(4),'+-',(Math.sqrt(c1)/a).toFixed(4),'with the dust map',(e1/d).toFixed(4),'+-',(Math.sqrt(f1)/d).toFixed(4));
 const k=all.map(x=>x.gathers.length).sort((x:number,y:number)=>x-y);console.log('clouds per region: median',k[k.length>>1],'95%',k[Math.floor(.95*k.length)],'most',k[k.length-1],'over 6:',k.filter((x:number)=>x>6).length,'of',k.length);}
// Column inside r (4/3 r x mean density) over the cloud's own, medians and spread: even if the small eddies' strength may go by width alone.
{const f=[.125,.25,.5,1],c=pick.map((h:any)=>{const g=h.gather,now=(p:number[],w:number)=>{const q=Ga.drawnGas([g],p,pc);return q.dense*mean(q.from)*field(q.from,w,q.drawn);};return f.map(x=>{let m=0;const R=x*g.radius,K=400;for(let i=0;i<K;i++){const r=Math.cbrt((i+.5)/K)*R/pc,z=1-2*((i*.6180339+.3)%1),a=2*Math.PI*((i*.4142135)%1),s=Math.sqrt(1-z*z)*r;m+=now([g.at[0]+s*Math.cos(a),g.at[1]+s*Math.sin(a),g.at[2]+z*r],.15*R/pc);}return 4/3*R*m/K*Fr.MSUN_PC3_PER_H/g.column;});});console.log('column inside r over the cloud\'s:',f.map((x,i)=>x+'R '+s3(c.map((v:number[])=>v[i]!))).join('  '));}
console.log('ms each',(t/pick.length).toFixed(1));
for(const [k,f] of [['mass',(x:any)=>x.m],['P/k',(x:any)=>x.P],['column',(x:any)=>x.S],['radius',(x:any)=>x.R],['came from',(x:any)=>x.F],['reach',(x:any)=>x.L],['pull',(x:any)=>x.A],['cloud mass/asked',(x:any)=>x.nR]] as any)console.log(k.padEnd(18),s3(rows.map(f)));
{const k=rows.map(x=>x.keep).sort((a,b)=>a-b);console.log('mass after/before',k[0].toFixed(5),k[k.length>>1].toFixed(5),k[k.length-1].toFixed(5));}
console.log('size relation, H cm^-3 within 5/10/20 pc: 1160 540 250');
for(const [lo,hi] of [[1,3],[3,10],[10,30],[30,1e9]]){const R=rows.filter(x=>x.q>=lo!&&x.q<hi!);if(R.length)console.log('Q49',lo,'n',R.length,[5,10,20].map((r,i)=>`<${r}pc map ${s3(R.map(x=>x.n0[i]))} cloud ${s3(R.map(x=>x.n1[i]))}`).join(' | '));}
