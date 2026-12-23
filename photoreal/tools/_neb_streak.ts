// Length of the noise's structure along the radius over its length across it, by scale: separations at which ln density
// differs as much. No light. Also: the two CPU fields against each other. argv: clouds, points per cloud
const P='/src/photometric/';const {findScenario}=await import(P+'presets') as any,{generateProceduralSplats}=await import(P+'procedural') as any,{sceneDust,sceneField}=await import(P+'physics/gas/birthplace') as any,Ga=await import(P+'physics/gas/gather') as any,{fastField}=await import('/tools/nebular/craft/field') as any;
const c=generateProceduralSplats({...findScenario('milky_way')!.params}).structureCtx,pc=1000*c.gas!.kpcPerUnit,dust=sceneDust(c),field=sceneField(dust),fast=fastField(dust);
const N=+(process.argv[2]??40),K=+(process.argv[3]??400),all=c.hii!.clusters.map((x:any)=>x.gather).filter((g:any)=>g&&g.pull>0),step=Math.max(1,Math.floor(all.length/N)),clouds=all.filter((_:any,i:number)=>i%step===0).slice(0,N);
let seed=11;const rnd=()=>{seed=(seed+0x6D2B79F5)|0;let q=Math.imul(seed^seed>>>15,1|seed);q=q+Math.imul(q^q>>>7,61|q)^q;return((q^q>>>14)>>>0)/4294967296;};
const ls=[1/16,1/8,1/4,1/2,1,2].flatMap(x=>[x,x*Math.SQRT2]),S=[0,1,2].map(()=>[new Float64Array(ls.length),new Float64Array(ls.length)]);let worst=0,n=0,mean=0;
for(const g of clouds)for(let i=0;i<K;i++){
 const z=1-2*rnd(),f=2*Math.PI*rnd(),e=Math.sqrt(1-z*z),d=[e*Math.cos(f),e*Math.sin(f),z],r=(.15+.55*rnd())*g.reach;
 const a=2*Math.PI*rnd(),u=[-Math.sin(f),Math.cos(f),0],v=[-z*Math.cos(f),-z*Math.sin(f),e],t=u.map((x,j)=>Math.cos(a)*x+Math.sin(a)*v[j]!);
 ls.forEach((l,q)=>{const w=l*r/8/pc,at=(o:number[],s:number)=>[0,1,2].map(j=>g.at[j]+(r*d[j]!+s*l*r*o[j]!)/pc);
  // 0: the disc's own noise there; 1: every eddy drawn in; 2: large ones only.
  const read=(p:number[],m:number)=>{if(!m)return Math.log(fast(p[0],p[1],p[2],w));const o=Ga.drawnGas([g],p,pc),D=m===1?{...o.drawn,inner:1e-9}:o.drawn;return Math.log(fast(o.from[0],o.from[1],o.from[2],w,undefined,w,D));};
  for(const m of [0,1,2])[d,t].forEach((o,k)=>{S[m]![k]![q]!+=(read(at(o,-.5),m)-read(at(o,.5),m))**2;});});
 if(i%20===0){const p=[0,1,2].map(j=>g.at[j]+r*d[j]!/pc),o=Ga.drawnGas([g],p,pc),w=.05*r/pc,x=field(o.from,w,o.drawn),y=fast(o.from[0],o.from[1],o.from[2],w,undefined,w,o.drawn);worst=Math.max(worst,Math.abs(x/y-1));mean+=y;n++;}
}
console.log('clouds',clouds.length,'two CPU fields differ by at most',worst.toExponential(1),'mean density factor',(mean/n).toFixed(3));
['disc','all drawn in','large only'].forEach((name,m)=>{const [R,T]=S[m]!;console.log(name.padEnd(13),ls.map((l,q)=>{
 // Separation along the radius with the same difference as l across it.
 const y=T![q]!;let k=0;while(k<ls.length-2&&R![k+1]!<y)k++;const s=Math.log(y/R![k]!)/Math.log(R![k+1]!/R![k]!);return `${l.toFixed(2)}r ${(ls[k]!*(ls[k+1]!/ls[k]!)**s/l).toFixed(2)} (rms ${Math.sqrt(y/K/clouds.length).toFixed(2)})`;}).join('  '));});
