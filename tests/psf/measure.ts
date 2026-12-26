import { fft2dInPlace } from '../../src/engine/camera/camera-optics';

export type Image = Float32Array | Float64Array;
const pi = Math.PI;
export function sample(a: Image, n: number, x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), k = j*n+i;
  if (i < 0 || j < 0 || i+1 >= n || j+1 >= n) return 0;
  x -= i;
  y -= j;
  return (1-y)*((1-x)*a[k]! + x*a[k+1]!) + y*((1-x)*a[k+n]! + x*a[k+n+1]!);
}

// Diameter of the equal-area half-peak contour, including disconnected lobes.
// Subdivide only cells intersected by the contour. Match the calibration's 40x grid.
export function width(a: Image, n: number, peak: number) {
  let area = 0;
  const h = peak/2;
  for (let y=0; y<n-1; y++) for (let x=0; x<n-1; x++) {
    const i = y*n+x;
    if (Math.max(a[i]!, a[i+1]!, a[i+n]!, a[i+n+1]!) < h) continue;
    if (Math.min(a[i]!, a[i+1]!, a[i+n]!, a[i+n+1]!) >= h) area++;
    else for (let j=0; j<40; j++) for (let k=0; k<40; k++)
      if (sample(a,n,x+k/40,y+j/40) >= h) area += 1/1600;
  }
  return 2*Math.sqrt(area/pi);
}

export function crossing(values: number[], target: number) {
  const i = values.findIndex(v => v <= target);
  if (i <= 0) return null; // unresolved before Nyquist
  const prev = values[i-1]!;
  return i-1 + (prev-target)/(prev-values[i]!);
}

export function transfer(a: Image, n: number) {
  const re = Float64Array.from(a), im = new Float64Array(n*n);
  fft2dInPlace(re, im, n);
  const dc = re[0]!;
  for (let i=0; i<re.length; i++) re[i] = Math.hypot(re[i]!,im[i]!)/dc;
  const radial: number[] = [], tangential: number[] = [], mean: number[] = [];
  const sums = new Float64Array(n), counts = new Uint32Array(n);
  for (let i=0; i<re.length; i++) {
    const x = i%n, y = Math.floor(i/n);
    const r = Math.round(Math.hypot(Math.min(x,n-x),Math.min(y,n-y)));
    sums[r]! += re[i]!;
    counts[r]!++;
  }
  for (let i=0; i<=n/2; i++) {
    radial.push(re[i]!);
    tangential.push(re[i*n]!);
    mean.push(sums[i]!/counts[i]!);
  }
  function frequency(v: number[], level: number) {
    const k = crossing(v,level);
    return k === null ? null : k/n;
  }
  return { plane:re, radial, tangential, mean, mtf50:frequency(mean,.5),
    radial50:frequency(radial,.5), tangential50:frequency(tangential,.5), cutoff:frequency(mean,.01) };
}

// Fold opposite rays. Report all resolved maxima at least twice the median,
// with a minimum separation of four degrees. Width is above local background.
export function azimuth(a: Image, n: number, cx: number, cy: number, radius: number, peak: number) {
  const profile = Array.from({length:360},(_,i) => {
    const angle = i*pi/360;
    let sum = 0;
    for (const sign of [-1,1]) for (let j=-4; j<=4; j++) {
      const r = sign*radius*(1+j/32);
      sum += sample(a,n,cx+r*Math.cos(angle),cy+r*Math.sin(angle));
    }
    return sum/(18*peak);
  });
  const at = (i:number) => profile[(i+360)%360]!;
  const halo = [...profile].sort((a,b)=>a-b)[180]!;
  const spikes: {degrees:number; width:number; relative:number; contrast:number|null}[] = [];
  for (const i of profile.keys()) {
    if (at(i) <= Math.max(2*halo,1e-7) || at(i)<=at(i-1) || at(i)<at(i+1)) continue;
    if (Array.from({length:15},(_,j)=>i+j-7).some(j=>at(j)>at(i))) continue;
    let span = 1;
    for (const s of [-1,1]) for (let j=1; j<180 && at(i+j*s)>(halo+at(i))/2; j++) span++;
    spikes.push({degrees:i/2,width:span/2,relative:at(i),contrast:halo ? at(i)/halo : null});
  }
  return {radius,profile,halo,spikes};
}

export function measure(a: Image, cx = Math.sqrt(a.length)/2, cy = cx) {
  const n = Math.sqrt(a.length);
  if (!Number.isInteger(n) || n & (n-1)) throw Error('Expected a square power-of-two stamp');
  let flux=0, x=0, y=0, peak=0;
  const bins = new Float64Array(n+1);
  for (let i=0; i<a.length; i++) {
    const v = a[i]!, dx=i%n-cx, dy=Math.floor(i/n)-cy;
    if (!(v>=0 && Number.isFinite(v))) throw Error('Invalid intensity');
    flux+=v;
    x+=dx*v;
    y+=dy*v;
    peak=Math.max(peak,v);
    bins[Math.ceil(Math.hypot(dx,dy))]! += v;
  }
  if (!(flux>0)) throw Error('Empty PSF');
  for (let i=1; i<bins.length; i++) bins[i]! += bins[i-1]!;
  const {plane, ...mtf} = transfer(a,n);
  // Keep a coarse centred 2D map for plots. Metrics use the full transform.
  const map = Array.from({length:32*32},(_,i) =>
    plane[((Math.floor(i/32)+16)%32*n/32)*n + (i+16)%32*n/32]!);
  const rings = [6,14,26,48,88].map(r=>azimuth(a,n,cx,cy,r,peak));
  return {flux,peak,x:x/flux,y:y/flux,fwhm:width(a,n,peak),ee:Array.from(bins,v=>v/flux),mtf,map,rings};
}
export type Metrics = ReturnType<typeof measure>;
