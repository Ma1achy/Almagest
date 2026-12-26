// Strains of the real regions: what the eddies' law gives thin, mean and dense sides.
import { eddyStrain, stirLength } from '/src/makers/galaxy/physics/nebular/stir';
const P='/src/';const {findScenario}=await import(P+'makers/galaxy/presets') as any;const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural') as any;
const all=generateProceduralSplats({...findScenario('milky_way')!.params}).structureCtx.hii!.clusters as any[];
const hc=await import(P+'makers/galaxy/scene/hii-clusters') as any,Fr=await import(P+'makers/galaxy/physics/nebular/front') as any;
const q=(a:number[],p:number)=>[...a].sort((x,y)=>x-y)[Math.floor(p*(a.length-1))]!,s=(a:number[])=>[.16,.5,.84].map(p=>q(a,p).toFixed(3)).join('/');
console.log('eddy speed at 1 pc, km/s',s(all.map(c=>c.eddy)));
for(const n0 of [10,50,200,1000])console.log('gas',n0,'strain',s(all.map(c=>{const R=Fr.spitzer(c.q,n0,Math.max(c.ageMyr,.02)),nII=Math.sqrt(3*c.q*.7/1e49/(4*Math.PI*7.61e-7*R**3));return eddyStrain(stirLength(R),c.eddy,c.ageMyr,n0,nII);})));
