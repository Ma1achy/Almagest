import {expect, it} from 'vitest';
import {defaultSessionState} from '../../src/session/renderer-session';
import {erf} from '../../src/photometric/observe/psf';
import {FIELD_FLOATS, stellarFootprint} from '../../src/photometric/scene/stellar-footprint';
import {resolvedStarFracOf} from '../../src/photometric/scene/populations';
import {buildGalaxyStructureContext} from '../../src/photometric/subsystems/galaxy-field';

// Independent forward integration of the inverse gather in the raster.
// Use the same PCG3D bit permutation as sky-and-lensing/hash.wgsl.
function point(ix:number,iy:number,level:number,seed:number) {
  let x=Math.imul(ix^seed,1664525)+1013904223;
  let y=Math.imul(iy^Math.imul(seed,0x9e3779b9),1664525)+1013904223;
  let z=Math.imul(level^Math.imul(seed,0x85ebca6b),1664525)+1013904223;
  x+=Math.imul(y,z);
  y+=Math.imul(z,x);
  z+=Math.imul(x,y);
  x^=x>>>16;
  y^=y>>>16;
  z^=z>>>16;
  x+=Math.imul(y,z);
  y+=Math.imul(z,x);
  z+=Math.imul(x,y);
  return [(x>>>8)/2**24,(y>>>8)/2**24,z>>>30] as const;
}

// Integrate the finite detector response including partial stars on both
// sides of the aperture. Interior stars have unit weight by partition of
// unity. Do not allocate the empty pixels of a trillion-pixel mosaic.
const radius = 11.5;
function enclosed(x:number,r:number) {
  if (Math.abs(x)<r-radius) return 1;
  if (Math.abs(x)>r+radius) return 0;
  let sum=0;
  const k=Math.SQRT1_2/2;
  for (let p=Math.max(-r,Math.floor(x)-12);p<Math.min(r,Math.floor(x)+13);p++) {
    sum+=.5*(erf((p+1-x)*k)-erf((p-x)*k));
  }
  return sum;
}

it('conserves flux across a fixed off-axis sky aperture while the sensor pitch changes',()=>{
  const {camera,params}=defaultSessionState(768,640,'spiral');
  Object.assign(camera,{orbitDistance:20912.27087115975,panGal:[.9499825198466845,.41990654392411064,0],
    inclDeg:22,azDeg:18,paDeg:0,sensorShortMm:6.4,framingCrop:1});
  const reserved=resolvedStarFracOf(params,buildGalaxyStructureContext(params));
  let previous=1;
  // One linear surface-brightness gradient across a two-by-two base-pixel
  // aperture. The integral is one, including the constant term.
  for (const zoom of [1,100,1000,10000,1000000]) {
    camera.focalLength_mm=12798.309773149767*zoom;
    const u=new Float32Array(FIELD_FLOATS);
    stellarFootprint(camera,params,reserved,u);
    const [bx,by]=new Int32Array(u.buffer,0,2);
    const a=u[4]!, b=u[5]!, c=u[6]!, d=u[7]!;
    const det=Math.abs(a*d-b*c);
    const r=zoom;
    let flux=u[8]!;
    for (let i=0;i<8;i++) {
      const share=u[12+4*i]!;
      if (!share) break;
      const n=2**i;
      const rx=(r+radius)*(Math.abs(d)+Math.abs(b))/det;
      const ry=(r+radius)*(Math.abs(a)+Math.abs(c))/det;
      let sum=0;
      for (let y=Math.floor((u[3]!-ry)*n);y<=(u[3]!+ry)*n;y++) {
        for (let x=Math.floor((u[2]!-rx)*n);x<=(u[2]!+rx)*n;x++) {
          const ix=bx!*n+x, iy=by!*n+y;
          const [jx,jy]=point(ix,iy,i,params.seed);
          const rank=((ix&1)+2*(iy&1)) ^ point(ix>>1,iy>>1,i,params.seed)[2];
          const weight=u[3*44+4*i+rank]!;
          const dx=(x+jx!)/n-u[2]!,dy=(y+jy!)/n-u[3]!;
          const px=a*dx+b*dy,py=c*dx+d*dy;
          sum+=weight*enclosed(px,r)*enclosed(py,r)*(1+(.03*px-.02*py)/r);
        }
      }
      flux+=sum*share*u[13+4*i]!/(4*r*r);
    }
    console.log({zoom,unresolved:u[8],flux});
    expect(Math.abs(flux-1)).toBeLessThan(.01);
    expect(u[8]).toBeLessThanOrEqual(previous);
    previous=u[8]!;
  }
  expect(previous).toBeLessThan(1e-7);
});

it('integrates a translated detector PSF even at integer pixel phase',()=>{
  for(let t=0;t<1;t+=1/32) {
    expect(enclosed(t,12)+enclosed(24-t,12)).toBeCloseTo(1,8);
    expect(enclosed(t,1)).toBeLessThan(.5);
  }
});
