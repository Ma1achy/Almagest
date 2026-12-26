const P='/src/';const {findScenario}=await import(P+'makers/galaxy/presets') as any;const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural');
const hc=await import(P+'makers/galaxy/scene/hii-clusters') as any,Fr=await import(P+'makers/galaxy/physics/nebular/front') as any,{sceneDust,sceneField}=await import(P+'makers/galaxy/physics/gas/birthplace') as any;
const c=generateProceduralSplats({...findScenario('milky_way')!.params}).structureCtx,pc=1000*c.gas!.kpcPerUnit,field=sceneField(sceneDust(c)),mean=hc.discMean(c,c.gas!);
const L=c.hii!.clusters.filter((x:any)=>x.ageMyr>.25&&x.ageMyr<6),st=Math.max(1,Math.floor(L.length/60));const o:any[]=[];
for(let i=0;i<L.length;i+=st){const x=L[i]!,b=hc.birthGas(x,pc,field,mean),m=Fr.buildFrontMap({q:x.q,ageMyr:x.ageMyr,rMax:hc.frontReach(x),spread:hc.sourceSpread(x,pc),dustToGas:10**x.logZ},b.density,32,48);
 const used=hc.regionPhotons(x),R=m.meanR,cm=3.0857e18,ray=.45*used/(4*Math.PI*Math.PI*(R*cm)**2)/(1e6/(4*Math.PI)),D=2*R,ne=Math.sqrt(used/(2.6e-13*4/3*Math.PI*(R*cm)**3));o.push({R,ray,nd:ne*D,q:x.q,D});}
const Q=(f:any)=>{const a=o.map(f).sort((p:any,q:any)=>p-q);return [.1,.25,.5,.75,.9].map(q=>+(a[Math.floor(q*(a.length-1))]).toPrecision(3));};
console.log('n',o.length,'R pc',Q((x:any)=>x.R),'mean Ha rayleigh',Q((x:any)=>x.ray),'n_e D',Q((x:any)=>x.nd));
console.log('EM',Q((x:any)=>x.ray*2.75));
const F=(r:number)=>-2.5*Math.log10(r*5.661e-18/(2.18e-9*1400));console.log('R-band mag/arcsec2 of that line alone',Q((x:any)=>-F(x.ray)).map((v:number)=>-v));
