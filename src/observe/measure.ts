/** Electrons, noise and signal to noise by arithmetic: what an exposure calculator does. The picture (expose.ts) must agree with it. */
import { ARCSEC, STEP_NM, type Spectrum } from './light';
import { answer, area, darkRate, type Gain, type Gear } from './gear';

/** Electrons a second from light at the front of the lens: photons a second, m2 and nm by the answer of each colour. */
export function electrons(g: Gear, light: Spectrum): number[] {
  const m2 = area(g.optics);
  return answer(g).map(a => { let sum = 0; for (let i = 0; i < a.length; i++) sum += a[i]! * light[i]!; return sum * STEP_NM * m2; });
}
/** Steradians that one pixel in the middle sees. */
export const pixelSr = (g: Gear) => (g.sensor.pixelUm * 1e-6 / g.optics.focalM) ** 2;
export const pixelArcsec2 = (g: Gear) => pixelSr(g) / (ARCSEC * ARCSEC);
/** Share of the pixels that have each colour. */
export const shares = (g: Gear) => g.sensor.qe.length === 3 ? [.25, .5, .25] : [1];

export interface Exposure { seconds: number; count: number; gain?: number }
export interface Scene {
  /** Light of the sky, a steradian. */ sky: Spectrum;
  /** Air temperature, degrees Celsius. */ airC?: number;
}
export const gainOf = (g: Gear, e: Exposure): Gain => g.sensor.gains[e.gain ?? 0] ?? g.sensor.gains[0];
/** Noise of one pixel of one exposure but for the target's own, as a variance, for each colour. */
export function pixelNoise(g: Gear, s: Scene, e: Exposure) {
  const gain = gainOf(g, e), dark = darkRate(g.sensor, s.airC ?? 10) * e.seconds;
  return electrons(g, s.sky).map(r => ({ sky: r * pixelSr(g) * e.seconds, dark, read: gain.readE ** 2 + gain.ePerStep ** 2 / 12 }));
}
/**
 * Signal to noise of a star, each pixel weighed as well as it can be. noisePixels: from the spread. Colours are put together.
 */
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
/** Signal to noise of a soft patch over so many pixels. `floor`: how evenly the sky can be taken away, as a share of it (flat frames, gradients). */
export function patchSignal(g: Gear, patch: Spectrum, pixels: number, s: Scene, e: Exposure, floor = .003) {
  const noise = pixelNoise(g, s, e), share = shares(g);
  let square = 0;
  electrons(g, patch).forEach((r, c) => {
    const n = noise[c]!, px = pixels * share[c]!, got = r * pixelSr(g) * e.seconds;
    square += (got * px * e.count) ** 2 / (px * e.count * (got + n.sky + n.dark + n.read) + (floor * n.sky * px * e.count) ** 2);
  });
  return Math.sqrt(square);
}
/** Seconds after which noise of reading is a tenth of the sky's (as a variance), in the best lit colour. */
export function skyLimited(g: Gear, s: Scene, gain?: number, times = 10) {
  const n = pixelNoise(g, s, { seconds: 1, count: 1, gain });
  return times * n[0]!.read / Math.max(...n.map(x => x.sky + x.dark));
}
/** Magnitude at which a star's ratio falls to `ratio`. */
export function faintest(ratio: number, f: (v: number) => number) {
  let lo = -5, hi = 35;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (f(m) > ratio) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
