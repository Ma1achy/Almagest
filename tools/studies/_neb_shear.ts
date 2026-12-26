const P='/src/';const {findScenario}=await import(P+'makers/galaxy/presets') as any;const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural');const {sceneShear}=await import(P+'makers/galaxy/physics/dust/scene-shear') as any;const {sceneDust}=await import(P+'makers/galaxy/physics/gas/birthplace') as any;
const s=generateProceduralSplats({...findScenario('milky_way')!.params}),c=s.structureCtx,f=sceneShear(c),p=sceneDust(c);
console.log('field',Object.keys(p),p.field?.shear,p.params?.shear,'kpcPerUnit',c.gas!.kpcPerUnit);
for(const r of [2,3,4,5,6,8,10,12]){const v=f(r/c.gas!.kpcPerUnit);console.log(r,v.map((x:number)=>x.toFixed(3)).join(' '),'x2.4',(2.4*v[1]).toFixed(2),'2A*24.5Myr with flat 230:',(230/r*.001022*24.5).toFixed(2))}
