const P='/src/';
const {buildGalaxyStructureContext}=await import(P+'makers/galaxy/subsystems/galaxy-field');
const {findScenario}=await import(P+'makers/galaxy/presets');
const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural');
const {associationClock}=await import(P+'makers/galaxy/subsystems/star-clusters');
const {vtDustField}=await import(P+'engine/volume/fill-tables');
const {dustField}=await import(P+'makers/galaxy/physics/dust/field');
const {molecularSite,random,cloudCatalogue}=await import(P+'makers/galaxy/physics/gas/clouds');
const {verticalAt}=await import(P+'makers/galaxy/physics/gas/vertical');
for(const id of ['milky_way','spiral']){
 const params=findScenario(id)!.params;
 const g=generateProceduralSplats(params,{obRootDonorSceneRevision:'x'});
 const d=g.obRootDonors!; const ctx=buildGalaxyStructureContext(params), gas=ctx.gas!, t=gas.tables;
 console.log(id,'nStellar',params.nStellar,'donors',d.length,'kpc/u',gas.kpcPerUnit,'mH2',t.mH2,'depl',t.depletion,'SFR',t.mH2/t.depletion);
 let m=0,y=0;const seed=params.seed>>>0;const n=Math.round(params.nStellar*.135);
 for(let i=0;i<n;i++){m+=1/(1-.99*random(seed,i,11));}
 const young=d.filter(x=>associationClock(seed,x.id.candidateIndex,0).ageMyr<4);
 console.log('slots',n,'sum rel mass',m,'young<4',young.length);
 const f=vtDustField(ctx,{},true);
 const p={topPeriod:f[0]!,ratio:f[1]!,shear:f[2]!,vertical:f[3]!,strength:f[4]!,core:f[5]!,regime:1,phase:[f[8]!,f[9]!,f[10]!] as [number,number,number]};
 const u=1/(1000*gas.kpcPerUnit);
 const T=performance.now();let N=0;
 for(const s of young.slice(0,6)){const c=s.positionHr;const r=Math.hypot(c[0],c[1])*gas.kpcPerUnit;
  const v=verticalAt(t.vertical,r);const sig=gas.sigma('H2',r,Math.atan2(c[1],c[0]));
  const nH=sig/(Math.sqrt(2*Math.PI)*v.H2.rms)*40.5/1.0; // Msun/pc3 -> H/cm3 (/0.0247)
  const st=(fp:number,R:number)=>{let a=0,b=0,q=0;for(let k=0;k<1500;k++){const x=[0,1,2].map(j=>c[j]!+(2*random(7,k,j)-1)*R*u) as [number,number,number];const F=Math.log(dustField(p,null,x,fp*u));a+=F;b+=F*F;q+=Math.exp(F);N++;}a/=1500;return [q/1500,Math.sqrt(b/1500-a*a)].map(x=>+x.toFixed(2));};
  console.log('r',r.toFixed(1),'SigH2',sig.toFixed(1),'h',v.H2.rms.toFixed(0),'nH',nH.toFixed(1),'z/h',((c[2])/u/v.H2.rms).toFixed(2),'10pc[mean,sd]',st(.2,10),'30pc',st(.5,30),'150pc',st(1,150));}
 console.log('us/eval',(performance.now()-T)*1000/N);
}
