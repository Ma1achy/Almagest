// Parity of the fast field with the renderer's twin, and variance of ln density by scale inside regions.
import { dustField, dustPoint } from '../../../src/makers/galaxy/physics/dust/field';
import { sceneDust } from '../../../src/makers/galaxy/physics/gas/birthplace';
import { fastField } from '../../../src/makers/galaxy/physics/dust/fast-field';
import { scene, region, type V3 } from './region';
const s=scene(),dust=sceneDust(s.ctx),fast=fastField(dust);
let worst=0;for(let i=0;i<300;i++){const a=i*2.4,r=.3+2*((i*.618)%1),p:[number,number,number]=[r*Math.cos(a),r*Math.sin(a),.01*Math.sin(i)],w=[1e-5,1e-3,.01][i%3]!;const u=dustField(dust,null,dustPoint(p,p[2]-dust.plane(p[0],p[1])),w,dust.turn),v=fast(p[0],p[1],p[2],w);worst=Math.max(worst,Math.abs(u/v-1))}
console.log('parity worst',worst.toExponential(2));
const fft=(re:Float64Array,im:Float64Array)=>{const n=re.length;for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){[re[i],re[j]]=[re[j]!,re[i]!];[im[i],im[j]]=[im[j]!,im[i]!]}}
 for(let l=2;l<=n;l<<=1){const a=-2*Math.PI/l;for(let i=0;i<n;i+=l)for(let k=0;k<l/2;k++){const c=Math.cos(a*k),d=Math.sin(a*k),u=i+k,v=u+l/2,x=re[v]!*c-im[v]!*d,y=re[v]!*d+im[v]!*c;re[v]=re[u]!-x;im[v]=im[u]!-y;re[u]+=x;im[u]+=y}}};
const N=64;
function spec(f:(p:V3,w:number)=>number,L:number){const re=new Float64Array(N**3),im=new Float64Array(N**3);let i=0,m=0;
 const W=(k:number)=>Math.sin(Math.PI*(k+.5)/N)**2;
 for(let z=0;z<N;z++)for(let y=0;y<N;y++)for(let x=0;x<N;x++){const v=Math.log(Math.max(1e-9,f([x,y,z].map(q=>(q+.5)/N*L-L/2) as V3,L/N)));re[i++]=v;m+=v}
 m/=N**3;i=0;let sd=0;for(let z=0;z<N;z++)for(let y=0;y<N;y++)for(let x=0;x<N;x++){const v=re[i]!-m;sd+=v*v;re[i++]=v*W(x)*W(y)*W(z)}
 const a=new Float64Array(N),b=new Float64Array(N);
 for(const st of [1,N,N*N])for(let q=0;q<N**3;q++){if(Math.floor(q/st)%N)continue;for(let k=0;k<N;k++){a[k]=re[q+k*st]!;b[k]=im[q+k*st]!}fft(a,b);for(let k=0;k<N;k++){re[q+k*st]=a[k]!;im[q+k*st]=b[k]!}}
 const P=new Float64Array(6),C=new Float64Array(6);i=0;const g=(k:number)=>k>N/2?k-N:k;
 for(let z=0;z<N;z++)for(let y=0;y<N;y++)for(let x=0;x<N;x++,i++){const k=Math.hypot(g(x),g(y),g(z));if(k<1||k>=N/2)continue;const o=Math.min(5,Math.floor(Math.log2(k)));P[o]+=re[i]!**2+im[i]!**2;C[o]++}
 const norm=1/(N**6*.375**3);return{sd:Math.sqrt(sd/N**3),v:[...P].slice(0,5).map(x=>x*norm),slope:[...P].slice(0,5).map((x,j)=>x/C[j]!)}}
const pc=s.pc;
for(const id of ['339.0.12','97.0.45','326.0.28']){const c=s.clusters.find(x=>x.id===id||x.others.some(o=>o.id===id))??s.clusters.filter(x=>x.id.startsWith(id.split('.').slice(0,2).join('.')+'.')).sort((a,b)=>b.q-a.q)[0];if(!c){console.log(id,'gone');continue}
 const g=region(s,c,false,24),R=g.map.meanR,at=(p:V3)=>c.centre.map((x,a)=>x+p[a]!/pc) as V3;
 const show=(n:string,q:ReturnType<typeof spec>)=>console.log(' ',n.padEnd(22),'rms ln',q.sd.toFixed(2),'| variance by size',q.v.map((x,j)=>`${(4*R/2**(j+1)).toFixed(0)}-${(4*R/2**j).toFixed(0)}:${x.toFixed(2)}`).join(' '),'| 3D slope',q.slope.slice(1).map((x,j)=>Math.log2(x/q.slope[j]!).toFixed(1)).join(' '));
 console.log(id,'R',R.toFixed(1),'sigma',c.sigmaPc.toFixed(1),'giant',c.cloudPc.toFixed(1),'age',c.ageMyr.toFixed(2));
 show('pattern',spec((p,w)=>s.field(...at(p),w/pc),4*R));
 show('gas of the region',spec((p,w)=>{const r=Math.hypot(...p);return g.cloud.density(p.map(x=>x/r) as V3,r,w)},4*R));
 const v=[...g.map.R].map(Math.log),w=[...g.map.solid],m=v.reduce((a,x,i)=>a+x*w[i]!,0),q=[...g.map.R].sort((a,b)=>a-b);console.log('  front radius 5/50/95%',[.05,.5,.95].map(f=>q[Math.floor(f*q.length)]!.toFixed(1)).join(' / '),'rms ln R',Math.sqrt(v.reduce((a,x,i)=>a+(x-m)**2*w[i]!,0)).toFixed(2),'open share',([...g.map.absorbed].reduce((a,x,i)=>a+(x<.99?w[i]!:0),0)).toFixed(2));
}
