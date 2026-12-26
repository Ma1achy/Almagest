const P='/src/';
const {buildGalaxyStructureContext}=await import(P+'makers/galaxy/subsystems/galaxy-field');
const {findScenario}=await import(P+'makers/galaxy/presets');
const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural');
const {hiiClusters}=await import(P+'makers/galaxy/scene/hii-clusters');
const {Q_PER_SFR}=await import(P+'makers/galaxy/physics/nebular/front');
for(const id of ['milky_way','spiral'])for(const t of [0,20,40]){
 const params={...findScenario(id)!.params,stellarTimeMyr:t};
 const d=generateProceduralSplats(params,{obRootDonorSceneRevision:'x'}).obRootDonors!; const ctx=buildGalaxyStructureContext(params),gas=ctx.gas!;
 const sfr=gas.tables.mH2/gas.tables.depletion;
 const h=hiiClusters(gas,(await import(P+'makers/galaxy/physics/gas/birthplace')).sceneDust(ctx),d);
 const q=h.clusters.map((c:any)=>c.q).sort((a:number,b:number)=>b-a);const N=(x:number)=>q.filter((y:number)=>y>x).length;
 const by=new Map<string,number>();for(const c of h.clusters){const k=c.id.split('.')[0];by.set(k,(by.get(k)??0)+c.q);}
 const cx=[...by.values()].sort((a,b)=>b-a);let half=0,s=0;while(s<h.q/2&&half<cx.length)s+=cx[half++]!;
 const sl=q.filter((x:number)=>x>1e49);const a=-1-sl.length/sl.reduce((s:number,x:number)=>s+Math.log(x/1e49),0);
 console.log(id,t,'SFR',sfr.toFixed(2),'Q/QSFR',(h.q/(sfr*Q_PER_SFR)).toFixed(2),'Qtot',h.q.toExponential(2),'smooth',(h.smoothQ/h.q).toFixed(2),'N>1e49..51',N(1e49),N(1e50),N(1e51),'alpha',a.toFixed(2),'half in',half,'cx top',cx[0]?.toExponential(1),'n',h.clusters.length,'cx>4e51',cx.filter(x=>x>4e51).length,'M max',Math.max(...d.map((x:any)=>x.birthMsun)).toExponential(1));
}
