// vite-node tools/film/halation-audit.ts
import {filmDevice} from '../../src/photometric/film/device';
import {cameraGate, gate, support, transport, type Plate} from '../../src/photometric/film/halation-mc';

const stock=filmDevice('cinestill').stock;
const sum=(a:Float64Array)=>a.reduce((s,v)=>s+v,0);
const {um,n}=support(stock);
for(const f of [1.4,2,2.8,4,8]) {
  const sine=1/(n*Math.sqrt(1+4*f*f));
  console.log({f,radius:2*um*sine/Math.sqrt(1-sine*sine)});
}
// Bracket the two principal indices. For the extraordinary ray iterate
// the uniaxial index ellipsoid at critical incidence. This estimates
// sensitivity to orientation, without simulating ray walk-off.
for (const [ordinary,axial] of [[1.57,1.57],[1.60,1.60],[1.64,1.49],[1.66,1.49],[1.66,1.66]]) {
  let index=ordinary;
  for(let i=0;i<12;i++) {
    const sin2=1/(index*index);
    index=1/Math.sqrt((1-sin2)/ordinary**2+sin2/axial**2);
  }
  const pet=filmDevice('portra_800').stock;
  const metrics=[ordinary,index].map(index=>{
    const base={...pet.base!,index};
    const {returned}=transport({...pet,base},635,2,30000);
    return {index,critical:200/Math.sqrt(index*index-1),red:sum(returned[0]!)};
  });
  console.log(JSON.stringify({ordinary,axial,metrics}));
}
for(const plate of ['black','anodised','chrome'] as Plate[]) for(const nm of [525,635,695]) {
  const camera=cameraGate(plate,nm);
  const path=transport(stock,nm,2,50000,undefined,0,camera,true);
  const c=nm===525 ? 1 : 0;
  const ranges=[[0,25],[25,150],[150,600],[600,3002]].map(([lo,hi])=>{
    const mass=(a:Float64Array)=>sum(a.slice(Math.ceil(lo/2),Math.ceil(hi/2)));
    return [mass(path.returned[c]!),...(['plate','front','repeat'] as const).map(
      key=>path.layers.reduce((s,l)=>s+mass(l[key][c]!),0))];
  });
  console.log(JSON.stringify({plate,nm,R:camera.plate,ranges}));
}
// Exact circular average of a finite disc at offset x, integrated over
// radial probability masses. No source-size threshold in the renderer.
const psf=transport(stock,635,2,100000,undefined,0,gate).returned[0]!;
for(const radius of [12,75,150,300]) {
  const profile=Array.from({length:451},(_,i)=>{
    const x=2*i;
    return psf.reduce((s,m,k)=>{
      const r=2*k;
      if(x+r<=radius) return s+m;
      if(Math.abs(x-r)>=radius) return s;
      return s+m*Math.acos((x*x+r*r-radius*radius)/(2*x*r))/Math.PI;
    },0);
  });
  const peaks=profile.flatMap((v,i)=>i>=100 && v>profile[i-1] && v>=profile[i+1] ? [2*i] : []);
  console.log(JSON.stringify({radius,peaks,profile:profile.filter((_,i)=>i%25===0)}));
}
