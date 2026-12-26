const P='/src/';const {findScenario}=await import(P+'makers/galaxy/presets') as any;const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural');
const {spiralArmAngleAtR,evalSpiralKinematics}=await import(P+'makers/galaxy/subsystems/galaxy-field') as any;
const {molecularSite}=await import(P+'makers/galaxy/physics/gas/clouds') as any;
const c=generateProceduralSplats({...findScenario('milky_way')!.params}).structureCtx,k=c.gas!.kpcPerUnit,s=Math.sin(Math.atan(c.tanPitch));
const off=(x:number,y:number)=>{const r=Math.hypot(x,y),kin=evalSpiralKinematics(c,r);let b=1e9;for(let j=0;j<c.arms.length;j++){let d=Math.atan2(y,x)-spiralArmAngleAtR(c,j,r,kin.dustPhaseRad);d=Math.atan2(Math.sin(d),Math.cos(d))*r*k*s*(kin.driftPerUnitTime<0?-1:1);if(Math.abs(d)<Math.abs(b))b=d;}return b;};
const med=(a:number[])=>{a.sort((p,q)=>p-q);return a[a.length>>1]??NaN;};
const sites=Array.from({length:4000},(_,i)=>molecularSite(c.gas,i,c.params.seed>>>0)).map((q:any)=>[q.r/k*Math.cos(q.phi),q.r/k*Math.sin(q.phi)]);
console.log('pitch',(Math.atan(c.tanPitch)*57.3).toFixed(1),'kpc: signed median | half-width about it | expected (Reid: 0.674 sigma of 336+36(R-8.15) pc) | even spread');
for(const [a,b] of [[4,5],[5,6],[6,7],[7,8],[8,9],[9,11]] as any)for(const [n,L] of [['regions',c.hii!.clusters.map((x:any)=>x.centre)],['cloud sites',sites]] as any){
 const o=L.filter((p:any)=>{const r=Math.hypot(p[0],p[1])*k;return r>=a&&r<b;}).map((p:any)=>off(p[0],p[1])),m=med([...o]),w=med(o.map((x:number)=>Math.abs(x-m))),R=(a+b)/2;
 console.log(a,b,n.padEnd(12),String(o.length).padStart(5),m.toFixed(2),'|',w.toFixed(2),'|',(.674*(336+36*(R-8.15))/1000).toFixed(2),'|',(2*Math.PI*R*s/c.arms.length/4).toFixed(2));}
