import rays from './rays.json' with { type: 'json' };
import {sample} from './measure';
import { PHYSICAL_CAMERA_PRESETS as cameras } from '../../src/engine/config/physical-cameras.gen';
import { REGISTERED_BANDS } from '../../src/makers/galaxy/bands.gen';
import {bandKernel} from '../../src/engine/camera/observe/psf';

// Use the same radii and folded angles as the empirical fits. These faint
// wings can approach the f32 FFT noise floor, so also evaluate the double
// precision kernel before GPU upload, at the exact measured angles.
export function referenceRays() {
  return Object.entries(rays).flatMap(([id,windows])=>{
    const band=REGISTERED_BANDS.find(b=>b.id===id)!;
    const cam=Object.values(cameras).find(c=>c.instrument===band.instrument)!;
    const {flux,radius:r}=bandKernel(cam,band.effectiveWavelengthUm);
    const n=2*r+1;
    const peak=flux[r*n+r]!;
    return windows.map(values=>{
      const [lo,hi,angle,ref,fit,contrast]=values as [number,number,number,number,number,number];
      const theta=angle*Math.PI/180;
      let sum=0,count=0;
      for(let i=5*lo;i<5*hi;i++) for(const sign of [-1,1]) {
        sum+=sample(flux,n,r+sign*i/5*Math.cos(theta),r+sign*i/5*Math.sin(theta));
        count++;
      }
      return {id,lo,hi,angle,ref,fit,contrast,model:sum/count/peak};
    });
  });
}
