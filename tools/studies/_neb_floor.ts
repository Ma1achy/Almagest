// All clouds, gas within 5/10/20 pc of the birthplace against Larson's m(r) = 460 Msun r^1.9 (r: radius; Kauffmann+2010b), for three floors.
const P='/src/';const {findScenario}=await import(P+'makers/galaxy/presets') as any;const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural') as any;
const hc=await import(P+'makers/galaxy/scene/hii-clusters') as any,{sceneDust,sceneField}=await import(P+'makers/galaxy/physics/gas/birthplace') as any,Ga=await import(P+'makers/galaxy/physics/gas/gather') as any;
const c=generateProceduralSplats({...findScenario('milky_way')!.params}).structureCtx,pc=1000*c.gas!.kpcPerUnit,dust=sceneDust(c),lay=hc.discLayers(c.gas!,dust.plane),field=sceneField(dust),n=(p:number[],w:number)=>lay.mean(p)*field(p,w),o=new Float64Array(5);
const q=(a:number[],p:number)=>[...a].sort((x,y)=>x-y)[Math.floor(p*(a.length-1))]!,s=(a:number[])=>[.16,.5,.84].map(p=>q(a,p).toPrecision(3)).join('/');
const hosts=(c.hii!.clusters as any[]).filter(x=>x.gather),want=(R:number)=>460*R**1.9/(4/3*Math.PI*R**3)/.03463;
console.log('Larson within 5/10/20 pc',[5,10,20].map(R=>want(R).toFixed(0)).join(' '));
for(const left of [.1,.3,.6]){const rows:any[]=[];for(const h of hosts){const g=Ga.gather(h.gather.at,h.gather.mass,lay.pressure(h.gather.at),pc,n,left);
 const now=(p:number[],w:number)=>{const q=Ga.drawnGas([g],p,pc);return q.dense*mean(q.from)*field(q.from,w,q.drawn);};
 rows.push({L:g.reach,A:g.pull,min:1-.2722*g.pull/Math.max(g.reach,1),n:[5,10,20,40].map(R=>{let m=0,sq=0;const K=400;for(let i=0;i<K;i++){const r=Math.cbrt((i+.5)/K)*R/pc,z=1-2*((i*.6180339+.3)%1),a=2*Math.PI*((i*.4142135)%1),e=Math.sqrt(1-z*z)*r,v=now([g.at[0]+e*Math.cos(a),g.at[1]+e*Math.sin(a),g.at[2]+z*r],.15*R/pc);m+=v/K;sq+=v*v/K;}return [m,sq/m];})});}
 console.log('floor',left,'clouds',rows.length,'reach',s(rows.map(x=>x.L)),'thinnest',s(rows.map(x=>x.min)));
 [5,10,20,40].forEach((R,i)=>console.log('  <',R,'pc: by volume',s(rows.map(x=>x.n[i][0])),'by mass',s(rows.map(x=>x.n[i][1])),'over Larson (volume)',(q(rows.map(x=>x.n[i][0]),.5)/want(R)).toFixed(2)));}
