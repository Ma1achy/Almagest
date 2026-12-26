const P='/src/';const {findScenario}=await import(P+'makers/galaxy/presets') as any;const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural');const {spiralArmAngleAtR,evalSpiralKinematics}=await import(P+'makers/galaxy/subsystems/galaxy-field') as any;
const s=generateProceduralSplats({...findScenario('milky_way')!.params}),c=s.structureCtx,g=c.gas!,k=g.kpcPerUnit;const t=c.hii!.clusters.find((x:any)=>x.id==='104.0.0');
const r=Math.hypot(t.centre[0],t.centre[1]),ph=Math.atan2(t.centre[1],t.centre[0]);
console.log('target R',(r*k).toFixed(3),'arms',c.arms.map((_:any,j:number)=>{const a=spiralArmAngleAtR(c,j,r,evalSpiralKinematics(c,r).dustPhaseRad);const d=Math.atan2(Math.sin(ph-a),Math.cos(ph-a));return (d*r*k*1000*Math.sin(Math.atan(c.tanPitch))).toFixed(0)+' pc'}));
for(const [n,step] of [['fine 10 pc',10],['wide 60 pc',60]] as const){console.log(n,'H2',Array.from({length:21},(_,i)=>g.sigma('H2',r*k,ph+(i-10)*step/1000/(r*k)).toFixed(1)).join(' '));}
console.log('HI 60',Array.from({length:21},(_,i)=>g.sigma('HI',r*k,ph+(i-10)*60/1000/(r*k)).toFixed(1)).join(' '));
