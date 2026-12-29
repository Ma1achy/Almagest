const P='/src/';
const {findScenario,PRESETS}=await import(P+'makers/galaxy/presets') as any;
const {generateGalaxyScene}=await import(P+'makers/galaxy/procedural');const {catalogueMetrics}=await import('/tools/dust/dust-metrics');
const {evalSpiralKinematics,spiralArmAngleAtR}=await import(P+'makers/galaxy/subsystems/galaxy-field');
for(const id of ['spiral','barred','milky_way'])for(const seed of [0,42,628,1365,3627]){const p={...findScenario(id)!.params};if(seed)p.seed=seed;
 const t0=performance.now();const s=generateGalaxyScene(p,{sampleColumns: true, obRootDonorSceneRevision:'x'});const ms=performance.now()-t0;const c=s.structureCtx,g=c.gas!,k=g.kpcPerUnit;const d=s.obRootDonors!;
 const L=d.reduce((a:number,x:any)=>a+x.luminosity1e6LsunR,0);const rs=d.map((x:any)=>[Math.hypot(x.positionHr[0],x.positionHr[1])*k,x.luminosity1e6LsunR/L]).sort((a:any,b:any)=>a[0]-b[0]);
 const q=[.1,.25,.5,.75,.9].map(u=>{let a=0;for(const [r,w] of rs){a+=w;if(a>=u)return r.toFixed(2);}});
 const bl=p.barLen*k;const sin=Math.sin(Math.atan(c.tanPitch));
 const mol=(f:(x:any)=>boolean)=>d.filter(f).reduce((a:number,x:any)=>a+x.luminosity1e6LsunR,0)/L;
 const arm=(x:any)=>{const [X,Y]=x.positionHr,r=Math.hypot(X,Y),ph=Math.atan2(Y,X),d0=evalSpiralKinematics(c,r).dustPhaseRad;return c.arms.some((_:any,j:number)=>{const e=ph-spiralArmAngleAtR(c,j,r,d0);return Math.abs(Math.atan2(Math.sin(e),Math.cos(e)))*r*k*sin<.5;});};
 let sig=0;for(const x of d)sig+=x.luminosity1e6LsunR/L*g.sigma('H2',Math.hypot(x.positionHr[0],x.positionHr[1])*k,Math.atan2(x.positionHr[1],x.positionHr[0]));
 console.log(id.padEnd(10),String(seed).padEnd(5),'Rd-ratio',catalogueMetrics(s).face.scaleOverRd?.toFixed(4),'R',q.join('/'),'bar',mol(x=>Math.hypot(x.positionHr[0],x.positionHr[1])*k<bl).toFixed(3),'arm',mol(arm).toFixed(3),'H2',sig.toFixed(1),'ms',ms.toFixed(0),'absBol',s.absorbedBol1e6Lsun.toFixed(0));}
