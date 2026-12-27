// Run with vite-node. Fit the native centred detector kernel to JDox MIRI
// Zero-Magnitude Flux Densities, Aperture Corrections, and Color Corrections,
// Table 2. These are calibration targets, not independent validation data.
import { PHYSICAL_CAMERA_PRESETS } from '../../src/engine/config/physical-cameras.gen';
import { REGISTERED_BANDS } from '../../src/makers/galaxy/spectrum/bands.gen';
import {bandKernel} from '../../src/engine/camera/telescope/psf';

import {radii, enclosed} from './miri-apertures';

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
