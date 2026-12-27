import { expect, it } from 'vitest';
import { computeMonochromaticFourierPsf } from '../../../../../src/engine/camera/optics';
import { PHYSICAL_CAMERA_PRESETS as cameras } from '../../../../../src/engine/config/physical-cameras.gen';
import { bandKernel, integralImage, telescopeKernels } from '../../../../../src/engine/camera/telescope/psf';
import { measure, transfer, sample, crossing } from '../../../../psf/measure';

const pi = Math.PI;
// Independent Bessel integral (integer orders, Schläfli representation).
function j(order:number, x:number) {
  let sum=0;
  for (let i=0; i<96; i++) {
    const t = pi*(i+.5)/96;
    sum += Math.cos(order*t-x*Math.sin(t));
  }
  return sum/96;
}

for (const e of [0,.35]) it('recovers the annular Airy law, obstruction '+e,()=>{
  const camera = {...cameras.ideal_space,centralObstructionRatio:e};
  const n=1024, scale=8, um=.55;
  const pitch=.206264806247*um/camera.apertureDiameterM/scale;
  const {psf} = computeMonochromaticFourierPsf(camera,um,n,pitch,4);
  const m = measure(psf);
  expect(m.flux).toBeCloseTo(1,6);
  const profile = Array.from({length:4097},(_,i)=>{
    const x = pi*i/1024;
    return i===0 ? 1 : (2*(j(1,x)-e*j(1,e*x))/(x*(1-e*e)))**2;
  });
  const diameter = 2*crossing(profile,.5)!/1024;
  if (!e) expect(Math.abs(diameter-1.03)).toBeLessThan(.002);
  // Bilinear detector interpolation at eight samples per lambda/D.
  expect(Math.abs(m.fwhm/scale-diameter)).toBeLessThan(.01);
  let ee=0;
  for (let i=1; i<profile.length; i++) {
    ee += pi*pi*(1-e*e)/4*(i*profile[i]!+(i-1)*profile[i-1]!)/1024**2;
    if (i%1024) continue;
    const x = pi*i/1024;
    if (!e) expect(ee).toBeCloseTo(1-j(0,x)**2-j(1,x)**2,5);
    // Compare equal finite apertures to cancel pupil-edge apodisation.
    const aperture = m.ee[i*scale/1024]!;
    const total = m.ee[4*scale]!;
    const end = profile.slice(1).reduce((s,v,k)=>s+(k+1)*v,0)*pi*pi*(1-e*e)/2/1024**2;
    expect(Math.abs(aperture/total-ee/end)).toBeLessThan(.006);
  }
  const mtf = transfer(psf,n);
  for (const axis of [mtf.radial,mtf.tangential]) {
    if (!e) for (let k=0;k<=n/scale;k++) {
      const u=k*scale/n;
      const ideal=2/pi*(Math.acos(u)-u*Math.sqrt(1-u*u));
      expect(Math.abs(axis[k]!-ideal)).toBeLessThan(.009);
    }
    expect(Math.abs(crossing(axis,.0001)!*scale/n-1)).toBeLessThan(.025);
  }
  if (!e) expect(Math.abs(m.mtf.mtf50!*scale-.404)).toBeLessThan(.009);
  expect(sample(psf,n,n/2,n/2)).toBe(m.peak);
});

it('conserves each incident cell under the finite-frame inverse aperture correction',()=>{
  const n = 17;
  for (const cam of [cameras.ideal_space,cameras.hst_acs,cameras.human_eye]) {
    const {radius:r,flux} = bandKernel(cam,.55,undefined,n-1,.55,true);
    const table = integralImage({radius:r,flux});
    const at = (x:number,y:number)=>table[y*(2*r+2)+x]!;
    // Test every basis vector. All subpixel deposits and extended sources
    // are nonnegative linear combinations of these vectors.
    for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
      const l=Math.max(0,r-x), t=Math.max(0,r-y);
      const h=Math.min(2*r+1,n+r-x), b=Math.min(2*r+1,n+r-y);
      const norm=at(h,b)-at(l,b)-at(h,t)+at(l,t);
      let sum=0;
      for (let j=t; j<b; j++) for (let i=l; i<h; i++) sum+=flux[j*(2*r+1)+i]!/norm;
      expect(sum).toBeCloseTo(1,12);
    }
  }
});

it('retains rings and finite-aperture energy through the resolved Ideal pixel box',()=>{
  const cam=cameras.ideal_space;
  const scale=8;
  const pitch=.206264806247*.55/cam.apertureDiameterM/scale;
  const {flux,radius:r}=bandKernel(cam,.55,pitch,127,.55,true);
  const a=new Float64Array(256**2);
  for(let y=-r;y<=r;y++) a.set(flux.subarray((y+r)*(2*r+1),(y+r+1)*(2*r+1)),(128+y)*256+128-r);
  const m=measure(a);
  const energy=(x:number)=>1-j(0,pi*x)**2-j(1,pi*x)**2;
  for (const x of [1,2,3,4]) expect(Math.abs(m.ee[x*scale]!/m.ee[4*scale]!-energy(x)/energy(4))).toBeLessThan(.006);
  expect(Math.abs(m.fwhm/scale-1.028)).toBeLessThan(.012);
  expect(Math.abs(m.mtf.mtf50!*scale-.404)).toBeLessThan(.009);
  expect(Math.abs(m.mtf.cutoff!*scale-1)).toBeLessThan(.05);
});

it('centres the unresolved GALEX NUV red wing on the common GPU stride',()=>{
  const camera=cameras.galex_uv;
  const kernels=telescopeKernels({camera,monochromatic:true,survey:{
    bandIds:['galex.nuv','galex.nuv','galex.nuv'], wavelengthsUm:[.1841,.2268,.2746],
  }},32);
  expect(kernels.map(k=>k.radius)).toEqual([32,32,32]);
  const red=kernels[2]!.flux;
  expect(red[32*65+32]).toBeGreaterThan(.95);
  expect(red.reduce((s,v)=>s+v,0)).toBeCloseTo(1,12);
});

it('fills the monochromatic dark ring when integrating a finite passband',()=>{
  const cam=cameras.ideal_space;
  const step=.206264806247*.55/cam.apertureDiameterM/8;
  const ring=(narrow:boolean)=>{
    const {flux,radius:r}=bandKernel(cam,.55,step,127,.55,narrow);
    return flux[r*(2*r+1)+r+10]!/flux[r*(2*r+1)+r]!;
  };
  expect(ring(false)).toBeGreaterThan(2*ring(true));
});
