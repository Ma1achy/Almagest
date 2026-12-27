/**
 * The light of a whole disc, without a job: how much sky each temperature covers as seen, by angle and feeding rate, and the Planck law. All temperatures of a
 * thin disc go as (feeding rate / mass)^1/4, so one table serves every mass and every band. For the usual disc, hole without spin.
 */
import { radiance } from '../../core/light/planck';
import type { Bands } from '../../core/light/bands';
import type { HoleDisc } from './index';
import { LOW, TABLE } from '../../generated/hole-far-table';

/** Degrees above the plane, one row of light each. */
export const ABOVE = [0.3, 3, 7, 12, 20, 30, 45, 60, 75, 88] as const;
const RATES = 7, STEP = 0.5, BINS = 128, BIN0 = -3.6, BIN = 0.028;
const raw = new Uint16Array(Uint8Array.from(atob(TABLE), c => c.charCodeAt(0)).buffer);
const share = (rate: number, angle: number, bin: number) => { const q = raw[(rate * ABOVE.length + angle) * BINS + bin]!; return q ? LOW * 2 ** ((q - 1) / 65534 * 24) : 0; };

/** ln of the temperature that sets the disc's scale (kinds/black-hole/core/src/model.rs, ln_star). */
export function lnStar(r: HoleDisc): number {
  const rgCm = 6.67430e-8 * 1.98841e33 * r.massSun / 2.99792458e10 ** 2;
  return Math.log(r.eddington * 1.257e38 * r.massSun / (1 - Math.sqrt(8 / 9) + r.stress) / (4 * Math.PI * rgCm ** 2) / 5.670374e-5) / 4;
}
/** For each angle of `ABOVE` three channels, nMgy per steradian over a disc of the record's outer radius seen flat on. */
export function farLight(r: HoleDisc, bands: Bands): Float32Array {
  const x = Math.min(Math.max((Math.log10(r.eddington) + 6) / STEP, 0), RATES - 1.0001), i = Math.floor(x), f = x - i, star = lnStar(r), out = new Float32Array(3 * ABOVE.length);
  for (let b = 0; b < BINS; b++) {
    const kelvin = Math.exp(star + BIN0 + b * BIN), light = bands.channels.map(c => c.reduce((s, [um, w]) => s + w * radiance(kelvin, um, bands.z), 0));
    for (let a = 0; a < ABOVE.length; a++) { const s = share(i, a, b) * (1 - f) + share(i + 1, a, b) * f; for (let k = 0; k < 3; k++) out[3 * a + k]! += s * light[k]!; }
  }
  return out;
}
/** The same at one height above the plane (its sine), straight between the rows. */
export function farAt(r: HoleDisc, bands: Bands, sine: number): [number, number, number] {
  const all = farLight(r, bands), deg = Math.asin(Math.min(Math.abs(sine), 1)) * 180 / Math.PI, up = ABOVE.findIndex(a => a >= deg), i = up < 0 ? ABOVE.length - 1 : Math.max(up, 1), f = Math.min(Math.max((deg - ABOVE[i - 1]!) / (ABOVE[i]! - ABOVE[i - 1]!), 0), 1);
  return [0, 1, 2].map(k => all[3 * (i - 1) + k]! * (1 - f) + all[3 * i + k]! * f) as [number, number, number];
}
