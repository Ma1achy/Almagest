import type { PhysicalCameraConfig } from '../../../../run/config/camera';
import { psfQuadrature } from './spectrum';
import { type Kernel, normalise } from './response';

export function rayleighArcsec(wavelengthUm: number, apertureM: number) {
  return 1.22 * .206264806247 * wavelengthUm / apertureM;
}

let airyTable: Float64Array | undefined;
let idealBand: { width: number; table: Float64Array } | undefined;
export function idealKernel(camera: PhysicalCameraConfig, narrow: boolean, disc: number, widest: number,
  maxOffset: number): Kernel {
  const bins = 128;
  airyTable ??= Float64Array.from({length:24*bins+1},(_,i)=>{
    let amplitude=0;
    for (let j=0; j<96; j++) {
      const t = Math.PI*(j+.5)/96;
      amplitude += Math.sin(t)**2*Math.cos(Math.PI*i/bins*Math.cos(t));
    }
    return (amplitude/48)**2;
  });
  let table = airyTable;
  if (!narrow) {
    const width = camera.filterFracBandwidth;
    if (idealBand?.width !== width) {
      const {scales,weights} = psfQuadrature(camera,1,17,[]);
      const mono = table;
      const band = mono.map((_,i)=>scales.reduce((sum,s,j)=>{
        const x = i*s, k = Math.floor(x);
        const v = k+1<mono.length ? mono[k]!+(x-k)*(mono[k+1]!-mono[k]!) : 0;
        return sum+weights[j]!*s*s*v;
      },0));
      idealBand = {width,table:band};
    }
    table = idealBand.table;
  }
  const radius = Math.min(maxOffset, Math.ceil(24*widest), 256);
  const n = 2*radius+1, flux = new Float64Array(n*n);
  const sub = Math.ceil(6/disc);
  for (let y=0; y<=radius; y++) for (let x=y; x<=radius; x++) {
    if (x>24*disc+1) break;
    let v=0;
    for (let j=0; j<sub; j++) for (let i=0; i<sub; i++) {
      const dx=x+(i+.5)/sub-.5, dy=y+(j+.5)/sub-.5;
      const t=Math.sqrt(dx*dx+dy*dy)*bins/disc;
      const k=Math.floor(t);
      if (k<24*bins) v+=table[k]!+(t-k)*(table[k+1]!-table[k]!);
    }
    for (const a of [-x,x]) for (const b of [-y,y]) {
      flux[(radius+b)*n+radius+a]=v;
      flux[(radius+a)*n+radius+b]=v;
    }
  }
  return normalise({radius,flux});
}

export function coreKernel(fwhm: number, widest: number, maxOffset: number): Kernel {
  const radius = Math.min(maxOffset, Math.max(2,Math.ceil(2*widest)), 2048);
  const n = 2*radius+1;
  const axis = new Float64Array(n);
  const sigma = fwhm / Math.sqrt(8*Math.LN2);
  for (let x=-radius;x<=radius;x++) {
    for (let j=-8;j<=8;j++) axis[x+radius]! += Math.exp(-.5*((x+j/17)/sigma)**2);
  }
  const flux = new Float64Array(n*n);
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) flux[y*n+x]=axis[x]!*axis[y]!;
  return normalise({radius,flux});
}
