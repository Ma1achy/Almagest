import { ARCSEC, STEP_NM, type Spectrum } from './light';
import { answer, area, darkRate, type Gain, type Gear } from './gear';

type ElectronsPerSecond = number;
type Seconds = number;

export function electrons(g: Gear, light: Spectrum): ElectronsPerSecond[] {
  const m2 = area(g.optics);
  return answer(g).map(a => { let sum = 0; for (let i = 0; i < a.length; i++) sum += a[i]! * light[i]!; return sum * STEP_NM * m2; });
}
export const pixelSr = (g: Gear) => (g.sensor.pixelUm * 1e-6 / g.optics.focalM) ** 2;
export const pixelArcsec2 = (g: Gear) => pixelSr(g) / (ARCSEC * ARCSEC);
export const shares = (g: Gear) => g.sensor.qe.length === 3 ? [.25, .5, .25] : [1];

export interface Exposure { seconds: number; count: number; gain?: number }
export interface Scene {
  sky: Spectrum;
  airC?: number;
}
export const gainOf = (g: Gear, e: Exposure): Gain => g.sensor.gains[e.gain ?? 0] ?? g.sensor.gains[0];
export const readVarianceE2 = (gain: Gain) => gain.readE ** 2 + gain.ePerStep ** 2 / 12;
export const fullScaleE = (g: Gear, gain: Gain) => Math.min(gain.fullE, (2 ** g.sensor.bits - 1 - g.sensor.offset) * gain.ePerStep);
export function pixelNoise(g: Gear, s: Scene, e: Exposure) {
  const gain = gainOf(g, e), dark = darkRate(g.sensor, s.airC ?? 10) * e.seconds;
  return electrons(g, s.sky).map(r => ({ sky: r * pixelSr(g) * e.seconds, dark, read: readVarianceE2(gain) }));
}
export function starSignal(g: Gear, star: Spectrum, noisePixels: number, s: Scene, e: Exposure) {
  const noise = pixelNoise(g, s, e), share = shares(g);
  let square = 0, all = 0;
  electrons(g, star).forEach((r, c) => {
    const n = noise[c]!, got = r * e.seconds;
    square += share[c]! * got * got / (got + noisePixels * (n.sky + n.dark + n.read)) * e.count;
    all += share[c]! * got;
  });
  return { ratio: Math.sqrt(square), electrons: all };
}
export function patchSignal(g: Gear, patch: Spectrum, pixels: number, s: Scene, e: Exposure, floor = .003) {
  const noise = pixelNoise(g, s, e), share = shares(g);
  let square = 0;
  electrons(g, patch).forEach((r, c) => {
    const n = noise[c]!, px = pixels * share[c]!, got = r * pixelSr(g) * e.seconds;
    square += (got * px * e.count) ** 2 / (px * e.count * (got + n.sky + n.dark + n.read) + (floor * n.sky * px * e.count) ** 2);
  });
  return Math.sqrt(square);
}
export function skyLimited(g: Gear, s: Scene, gain?: number, times = 10): Seconds {
  const n = pixelNoise(g, s, { seconds: 1, count: 1, gain });
  return times * n[0]!.read / Math.max(...n.map(x => x.sky + x.dark));
}
export function faintest(ratio: number, f: (v: number) => number) {
  let lo = -5, hi = 35;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (f(m) > ratio) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
