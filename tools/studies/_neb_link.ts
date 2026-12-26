const P='/src/';
const {buildGalaxyStructureContext,evalYoungMidplaneZ}=await import(P+'makers/galaxy/subsystems/galaxy-field');
const {findScenario}=await import(P+'makers/galaxy/presets');
const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural');
const {hiiClusters}=await import(P+'makers/galaxy/scene/hii-clusters');const F=await import(P+'makers/galaxy/physics/nebular/front');
const {vtDustField}=await import(P+'engine/volume/fill-tables');const {dustField}=await import(P+'makers/galaxy/physics/dust/field');
const {verticalAt}=await import(P+'makers/galaxy/physics/gas/vertical');const {random}=await import(P+'makers/galaxy/physics/gas/clouds');
const {sceneDust}=await import(P+'makers/galaxy/physics/gas/birthplace');const Q0=(a:number[])=>{a.sort((x,y)=>x-y);return [.1,.25,.5,.75,.9].map(p=>+a[Math.floor(p*(a.length-1))]!.toPrecision(2)).join(' ');};
const PH=(ctx:any,gas:any,p:any,w:number)=>dustField(sceneDust(ctx),null,p,w/(1000*gas.kpcPerUnit));
for(const id of ['milky_way','spiral']){
const params=findScenario(id)!.params;
const d=generateProceduralSplats(params,{obRootDonorSceneRevision:'x'}).obRootDonors!; const ctx=buildGalaxyStructureContext(params),gas=ctx.gas!;
console.time('gen2');generateProceduralSplats({...params,stellarTimeMyr:1},{obRootDonorSceneRevision:'x'});console.timeEnd('gen2');
{for(const [lo,hi] of [[0,2],[2,5],[5,10],[10,20],[20,72]]){const l=d.filter((c:any)=>c.ageMyr>=lo!&&c.ageMyr<hi!);console.log('slots age',lo,hi,'N',l.length,'PHI2',Q0(l.map((c:any)=>PH(ctx,gas,c.positionHr,2))),'PHI10',Q0(l.map((c:any)=>PH(ctx,gas,c.positionHr,10))));}}
 const pop=hiiClusters(gas,(await import(P+'makers/galaxy/physics/gas/birthplace')).sceneDust(ctx),d); const u=1000*gas.kpcPerUnit,pc=1/u;
const f=vtDustField(ctx,{},true), dp={topPeriod:f[0]!,ratio:f[1]!,shear:f[2]!,vertical:f[3]!,strength:f[4]!,core:f[5]!,regime:1,phase:[f[8]!,f[9]!,f[10]!] as any};
const phi=(p:any,w:number)=>dustField(dp,null,p,w*pc);
const mean=(p:any)=>{const r=Math.hypot(p[0],p[1])*gas.kpcPerUnit,ph=Math.atan2(p[1],p[0]),v=verticalAt(gas.tables.vertical,r),z=(p[2]-evalYoungMidplaneZ(ctx,r/gas.kpcPerUnit,ph))*u;
 const g=(s:number,h:number)=>s/(Math.sqrt(2*Math.PI)*h)*Math.exp(-.5*(z/h)**2);
 return (g(gas.sigma('H2',r,ph),v.H2.rms)+g(gas.sigma('HI',r,ph),v.HI.rms))/F.MSUN_PC3_PER_H;};
const q=(a:number[])=>{a.sort((x,y)=>x-y);return [.1,.25,.5,.75,.9].map(p=>+a[Math.floor(p*(a.length-1))]!.toPrecision(2)).join(' ');};
let list=pop.clusters.filter((c:any)=>c.q>1e49);const st=Math.max(1,Math.floor(list.length/200));list=list.filter((_:any,i:number)=>i%st===0);
const before:any={2:[],10:[],n:[],m:[]};const res:any={};
for(const c of list){before[2].push(phi(c.centre,2));before[10].push(phi(c.centre,10));before.m.push(mean(c.centre));before.n.push(mean(c.centre)*phi(c.centre,2));}
console.log(id,'N',list.length,'mean n',q(before.m));console.log('BEFORE phi@2pc',q(before[2]),'| phi@10pc',q(before[10]),'| n@2pc',q(before.n));
for(const reach of [30,60,100]){const a:any={n2:[],n10:[],mv:[]};
 for(const [i,c] of list.entries()){let best=c.centre as number[],bv=-1;let R=reach;
  for(const [k,w,count] of [[1,12,64],[.35,6,32],[.12,2.5,24]] as const){const o=best;bv=mean(o)*phi(o,w);for(let j=0;j<count;j++){const z=2*random(9,i*1000+j,0+3*(k<1?1:0))-1,t=6.2832*random(9,i*1000+j,1),r=R*k*Math.cbrt(random(9,i*1000+j,2)),s=Math.sqrt(1-z*z);
    const p=[o[0]!+r*s*Math.cos(t)*pc,o[1]!+r*s*Math.sin(t)*pc,o[2]!+r*z*pc];const v=mean(p)*phi(p,w);if(v>bv){bv=v;best=p;}}}
  a.n2.push(mean(best)*phi(best,2));a.n10.push(mean(best)*phi(best,10));a.mv.push(Math.hypot(...best.map((x,k)=>x-c.centre[k]!))*u);}
 console.log('AFTER reach',reach,'n@2pc',q(a.n2),'| n@10pc',q(a.n10),'| moved pc',q(a.mv));}
}
