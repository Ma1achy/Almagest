const P='/src/';const {findScenario}=await import(P+'makers/galaxy/presets') as any;const {generateProceduralSplats}=await import(P+'makers/galaxy/procedural');
const {spiralArmAngleAtR,evalSpiralKinematics}=await import(P+'makers/galaxy/subsystems/galaxy-field') as any;
const s=generateProceduralSplats({...findScenario('milky_way')!.params}),c=s.structureCtx,k=c.gas!.kpcPerUnit,g=c.gas!;
const bar=(c.params.barLen??0)*k;console.log('bar half length kpc',bar.toFixed(2),'wBar',c.wBar,'arms',c.armsEff,'regions',c.hii!.clusters.length);
const E=[0,1,2,3,4,5,6,7,8,9,10,12,16],B=E.slice(1).map((b,i)=>({r:`${E[i]}-${b}`,n:0,q:0,h2:0,sfr:0,d:[] as number[]}));
const prof=(g as any).tables.profiles;
for(const x of c.hii!.clusters){const r=Math.hypot(x.centre[0],x.centre[1])*k,i=E.findIndex(e=>e>r)-1;if(i<0||i>=B.length)continue;B[i]!.n++;B[i]!.q+=x.q;
 let best=1e9;for(let j=0;j<c.arms.length;j++){const a=spiralArmAngleAtR(c,j,r/k,evalSpiralKinematics(c,r/k).dustPhaseRad),d=Math.abs(Math.atan2(Math.sin(Math.atan2(x.centre[1],x.centre[0])-a),Math.cos(Math.atan2(x.centre[1],x.centre[0])-a)))*r*Math.sin(Math.atan(c.tanPitch));best=Math.min(best,d);}B[i]!.d.push(best);}
let Q=0,H=0;B.forEach((b,i)=>{for(let j=0;j<40;j++){const r=E[i]!+(j+.5)/40*(E[i+1]!-E[i]!);b.h2+=prof.sigmaH2(r)*2*Math.PI*r*(E[i+1]!-E[i]!)/40*1e6;}Q+=b.q;H+=b.h2;});
const N=c.hii!.clusters.length;for(const b of B){b.d.sort((a,z)=>a-z);console.log(b.r.padEnd(6),'n',String(b.n).padStart(4),(b.n/N*100).toFixed(0).padStart(3)+'%','Q',(b.q/Q*100).toFixed(0).padStart(3)+'%','H2 mass',(b.h2/H*100).toFixed(0).padStart(3)+'%','median kpc from arm',b.d.length?b.d[b.d.length>>1]!.toFixed(2):'-');}
// inside the bar's radius: angle from the bar's long axis
const inb=c.hii!.clusters.filter((x:any)=>Math.hypot(x.centre[0],x.centre[1])*k<bar&&Math.hypot(x.centre[0],x.centre[1])*k>.6);const ba=(c as any).barAngleRad??c.params.barAngleRad??0;const h=new Array(6).fill(0),hq=new Array(6).fill(0);for(const x of inb){let a=Math.atan2(x.centre[1],x.centre[0])-ba;a=Math.abs(Math.atan2(Math.sin(2*a),Math.cos(2*a))/2);const i=Math.min(5,Math.floor(a/(Math.PI/2)*6));h[i]++;hq[i]+=x.q;}
console.log('in bar radius',inb.length,'by 15 deg from its axis',h,'keys',Object.keys(c).filter(x=>/bar/i.test(x)));
const lg=c.hii!.clusters.map((x:any)=>Math.log10(x.q)).sort((a:number,b:number)=>a-b);console.log('log Q 5/50/95/max',[.05,.5,.95,.999].map(q=>lg[Math.floor(q*lg.length)]!.toFixed(2)));
console.log('total Q',c.hii!.q.toExponential(2),'smooth',c.hii!.smoothQ.toExponential(2),'others',c.hii!.clusters.reduce((a:number,x:any)=>a+x.others.length,0));
