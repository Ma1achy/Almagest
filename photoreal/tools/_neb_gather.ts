// Clouds gathered from the scene's own gas: mass kept, density against the size relation, time. argv: number of complexes
const P='/src/photometric/';const {findScenario}=await import(P+'presets') as any;const {generateProceduralSplats}=await import(P+'procedural');
const hc=await import(P+'volume/hii-clusters') as any,Fr=await import(P+'physics/nebular/front') as any,{sceneDust,sceneField}=await import(P+'physics/gas/birthplace') as any,Ga=await import(P+'physics/gas/gather') as any;
const c=generateProceduralSplats({...findScenario('milky_way')!.params}).structureCtx,pc=1000*c.gas!.kpcPerUnit,mean=hc.discMean(c,c.gas!),press=hc.discPressure(c,c.gas!),field=sceneField(sceneDust(c));
const all=c.hii!.clusters as any[],most=+(process.argv[2]??40),hosts=all.filter(x=>x.cloudGas),pick=hosts.filter((_,i)=>i%Math.max(1,Math.floor(hosts.length/most))===0).slice(0,most);
const q=(a:number[],p:number)=>{a=[...a].sort((x,y)=>x-y);return a[Math.floor(p*(a.length-1))]!;},s3=(a:number[])=>[.16,.5,.84].map(p=>q(a,p).toPrecision(3)).join('/');
console.log('complexes',hosts.length,'measured',pick.length);
const rows:any[]=[];let t=0;
const n=(p:number[],w:number)=>mean(p)*field(p,w),o=new Float64Array(5);
for(const h of pick){const born=h.cloudPc**3*(2*Math.PI)**1.5*hc.CLOUD_N*Fr.MSUN_PC3_PER_H*hc.CLOUD_EFFICIENCY,site=h.cloudAt,t0=performance.now();
 const g=Ga.gather(site,born/hc.CLOUD_EFFICIENCY,press(site),pc,n);t+=performance.now()-t0;
 const now=(p:number[],w:number)=>{o[3]=1;o[4]=1;Ga.gatherPoint(g,p,pc,o);return o[3]!*n([o[0]!,o[1]!,o[2]!],w*o[4]!);};
 const inside=(R:number,f:any,K=400,c=site,w=.15*R)=>{let m=0;for(let i=0;i<K;i++){const r=Math.cbrt((i+.5)/K)*R/pc,z=1-2*((i*.6180339+.3)%1),a=2*Math.PI*((i*.4142135)%1),s=Math.sqrt(1-z*z)*r;m+=f([c[0]+s*Math.cos(a),c[1]+s*Math.sin(a),c[2]+z*r],w/pc);}return m/K;};
 const keep=g.pull?inside(1.05*g.reach,now,40000,site,.1*g.reach)/inside(1.05*g.reach,n,40000,site,.1*g.reach):1;
 rows.push({q:h.q/1e49,m:g.mass,P:press(site),S:g.column,R:g.radius,F:g.from,L:g.reach,A:g.pull,keep,n0:[5,10,20].map(R=>inside(R,n)),n1:[5,10,20].map(R=>inside(R,now)),nR:inside(g.radius,now)/(g.mass/Fr.MSUN_PC3_PER_H/(4/3*Math.PI*g.radius**3))});}
console.log('ms each',(t/pick.length).toFixed(1));
for(const [k,f] of [['mass',(x:any)=>x.m],['P/k',(x:any)=>x.P],['column',(x:any)=>x.S],['radius',(x:any)=>x.R],['came from',(x:any)=>x.F],['reach',(x:any)=>x.L],['pull',(x:any)=>x.A],['mass after/before',(x:any)=>x.keep],['cloud mass/asked',(x:any)=>x.nR]] as any)console.log(k.padEnd(18),s3(rows.map(f)));
console.log('size relation, H cm^-3 within 5/10/20 pc: 1160 540 250');
for(const [lo,hi] of [[1,3],[3,10],[10,30],[30,1e9]]){const R=rows.filter(x=>x.q>=lo!&&x.q<hi!);if(R.length)console.log('Q49',lo,'n',R.length,[5,10,20].map((r,i)=>`<${r}pc map ${s3(R.map(x=>x.n0[i]))} cloud ${s3(R.map(x=>x.n1[i]))}`).join(' | '));}
