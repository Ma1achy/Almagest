import {cineSeconds} from '../../../../data/devices/imax';
import type { CameraSettings } from '../settings';

// Equivalent incident reading for K=12.5 and a flat receptor C=250.
// A scene cannot tell us the actual illumination at the subject.
export function incidentStop(lux:number, ei:number, transmission:number, lo:number, hi:number) {
  return Math.min(hi,Math.max(lo,Math.sqrt(lux*ei*transmission*cineSeconds/250)));
}

// Meter a circular one-degree spot on the unprocessed scene. Use the
// same photometric normalisation as FilmPass (nMgy/render pixel).
export async function alexaSpot(session:Pick<CameraSettings, 'readback' | 'obs'>) {
  const {planar,width,height,pixelScaleArcsec}=await session.readback({stage:'scene'});
  const n=width*height;
  const radius=Math.max(1,1800/pixelScaleArcsec);
  let sum=0,count=0;
  for(let y=Math.max(0,Math.floor(height/2-radius));y<Math.min(height,height/2+radius);y++) {
    for(let x=Math.max(0,Math.floor(width/2-radius));x<Math.min(width,width/2+radius);x++) {
      if ((x+.5-width/2)**2+(y+.5-height/2)**2>radius**2) continue;
      const i=y*width+x;
      sum+=.21*planar[i]!+.72*planar[n+i]!+.07*planar[2*n+i]!;
      count++;
    }
  }
  const luminance=sum/count*108864e-9/pixelScaleArcsec**2;
  const rate=Math.max(1e-12,luminance*800*.85/12.5);
  const f=incidentStop(20*luminance,800,.85,2.8,22);
  // A tracked stack is aligned. Expose each frame independently.
  const seconds=(session.obs.stackCount??1)>1 ? Math.min(358/7200,Math.max(5/21600,f*f/rate)) : cineSeconds;
  return {apertureDiameterM:.05/f,exposureTimeSec:seconds};
}
