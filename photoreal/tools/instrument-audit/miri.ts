// Run with vite-node. Fit the native centred detector kernel to JDox MIRI
// Zero-Magnitude Flux Densities, Aperture Corrections, and Color Corrections,
// Table 2. These are calibration targets, not independent validation data.
import {PHYSICAL_CAMERA_PRESETS, REGISTERED_BANDS} from '../../src/photometric/generated/config';
import {bandKernel, type Kernel} from '../../src/photometric/observe/psf';

const radii = {
  f560w:[3.87,10.78,18.39], f770w:[4.22,8.92,14.64], f1000w:[4.60,6.70,11.58],
  f1130w:[4.92,7.06,11.22], f1280w:[5.18,7.61,10.99], f1500w:[5.69,8.63,11.45],
  f1800w:[6.29,10.09,12.52], f2100w:[7.91,11.90,16.07], f2550w:[9.18,14.03,17.71],
};

function enclosed({radius:r,flux}: Kernel, aperture:number) {
  let sum=0;
  const limit=Math.ceil(aperture), samples=32;
  for(let y=-limit;y<=limit;y++) for(let x=-limit;x<=limit;x++) {
    let inside=0;
    for(let j=0;j<samples;j++) for(let i=0;i<samples;i++) {
      const dx=x+(i+.5)/samples-.5, dy=y+(j+.5)/samples-.5;
      if(dx*dx+dy*dy<=aperture*aperture) inside++;
    }
    sum+=flux[(y+r)*(2*r+1)+x+r]!*inside/(samples*samples);
  }
  return sum;
}

for(const [filter, apertures] of Object.entries(radii)) {
  const b=REGISTERED_BANDS.find(b=>b.id==='jwst.miri.'+filter)!;
  const original=b.cruciform, cache=new Map<string,Float32Array>();
  function energy(amplitude:number) {
    // This standalone calibration process changes only the in-memory band.
    b.cruciform=amplitude;
    const w=b.effectiveWavelengthUm;
    const k=bandKernel(PHYSICAL_CAMERA_PRESETS.jwst_miri,w,.11,255,w,false,w,cache);
    return apertures.map(r=>enclosed(k,r));
  }
  const base=energy(0);
  let fit=0;
  if(original) {
    // Each EE is (E0 + a E1)/(1 + a M). Recover M from two probes
    // and solve unweighted least squares for a/(1+a M).
    const step=.001, one=energy(step), two=energy(2*step);
    const ratio=(two[0]!-base[0]!)/(one[0]!-base[0]!);
    const mass=(2-ratio)/(2*step*(ratio-1));
    const slope=one.map((v,i)=>(v-base[i]!)*(1/step+mass));
    const mix=slope.reduce((s,v,i)=>s+v*([.70,.80,.85][i]!-base[i]!),0) /
      slope.reduce((s,v)=>s+v*v,0);
    fit=Math.max(0,mix/(1-mass*mix));
  }
  console.log(JSON.stringify({filter,fit,base,energy:fit ? energy(fit) : base}));
  b.cruciform=original;
}
