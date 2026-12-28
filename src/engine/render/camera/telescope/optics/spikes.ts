import { type Kernel, windowWeight } from './response';
import { computeEffectiveCollectingAreaM2 } from '../../optics';
import type { PhysicalCameraConfig } from '../../../../run/config/camera';

export function extendSpikes(k: Kernel, camera: PhysicalCameraConfig, disc: number, limit: number,
  taper: number, scales: readonly number[], weights: readonly number[]) {
  const radius = Math.ceil(limit);
  const stride = 2 * radius + 1;
  const flux = new Float64Array(stride ** 2);
  const size = 2 * k.radius + 1;
  for (let y = 0; y < size; y++)
    flux.set(k.flux.subarray(y * size, (y + 1) * size), (radius - k.radius + y) * stride + radius - k.radius);
  const area = computeEffectiveCollectingAreaM2(camera) / camera.apertureDiameterM ** 2;
  for (const vane of camera.spiderVanes) {
    const b2 = (vane.offsetFrac ?? 0) ** 2;
    const chord = (r: number) => Math.sqrt(Math.max(0, r*r - b2));
    const length = (chord(camera.outerPupilRatio ?? 1) - chord(camera.centralObstructionRatio))
      * (vane.halfChord ? .5 : 1);
    const w = vane.widthFrac, angle = vane.angleDeg * Math.PI / 180;
    const dx = -Math.sin(angle), dy = Math.cos(angle);
    const dr = .25;
    for (let r = .65 * disc; r < limit; r += dr) {
      let density = 0;
      for (let m = 0; m < scales.length; m++) {
        const scale = scales[m]!;
        const u = Math.PI * w * r / scale;
        density += weights[m]! * (Math.sin(u) / u) ** 2 / scale;
      }
      const energy = dr * w*w * length / area * density * (1 - windowWeight(r, disc)) * windowWeight(r, taper);
      for (const sign of [-1, 1]) {
        const x = radius + sign*r*dx, y = radius + sign*r*dy;
        const i = Math.floor(x), j = Math.floor(y), a = x-i, b = y-j;
        const p = j*stride + i;
        flux[p]! += energy*(1-a)*(1-b);
        flux[p+1]! += energy*a*(1-b);
        flux[p+stride]! += energy*(1-a)*b;
        flux[p+stride+1]! += energy*a*b;
      }
    }
  }
  return {radius, flux};
}

// source: van den Berg et al. (PMID 15980257)
export function coronaRays(core: number, airy: number) {
  const count = Math.max(1, Math.round(2 * Math.PI * core / airy));
  const power = new Float64Array(count);
  let seed = 16807, sum = 0;
  for (let i = 0; i < count; i++) {
    seed = (16807 * seed) % 2147483647;
    power[i] = -Math.log(seed / 2147483647);
    sum += power[i]!;
  }
  return power.map(v => v * count / sum);
}
export function ocularCorona(core: number, airy: number) {
  const power = coronaRays(core, airy), count = power.length;
  return (x: number, y: number) => {
    const t = (1 + Math.atan2(y, x) / (2 * Math.PI)) * count;
    const i = Math.floor(t), f = t - i;
    const value = (1-f)*power[i % count]! + f*power[(i+1) % count]!;
    return 1 + (value - 1) * Math.min(1, Math.hypot(x,y) / core, airy);
  };
}
