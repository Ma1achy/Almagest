import { gravityCm3GS2, lightSpeedCmS, solarMassG, stefanErgCm2SK4 } from '../../../../core/physics/constants';
import { radiance } from '../../../../core/physics/light/planck';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { HoleDisc } from '../index';
import { LOW, TABLE } from '../../../../generated/hole-far-table.gen';

export const ABOVE = [0.3, 3, 7, 12, 20, 30, 45, 60, 75, 88] as const;
const RATES = 7, STEP = 0.5, BINS = 128, BIN0 = -3.6, BIN = 0.028;
const raw = new Uint16Array(Uint8Array.from(atob(TABLE), c => c.charCodeAt(0)).buffer);
const share = (rate: number, angle: number, bin: number) => { const q = raw[(rate * ABOVE.length + angle) * BINS + bin]!; return q ? LOW * 2 ** ((q - 1) / 65534 * 24) : 0; };
type FarDiscFault = { kind: 'part-not-in-yet'; what: string };

function lnStarForStillDisc(r: HoleDisc): number {
  const rgCm = gravityCm3GS2 * solarMassG * r.massSun / lightSpeedCmS ** 2;
  return Math.log(r.eddington * 1.257e38 * r.massSun / (1 - Math.sqrt(8 / 9) + r.stress) / (4 * Math.PI * rgCm ** 2) / stefanErgCm2SK4) / 4;
}
export function farLight(r: HoleDisc, bands: Bands): Result<Float32Array, FarDiscFault> {
  if (r.spin !== 0) return failed({ kind: 'part-not-in-yet', what: 'far light from a spinning black hole disc' });
  const x = Math.min(Math.max((Math.log10(r.eddington) + 6) / STEP, 0), RATES - 1.0001), i = Math.floor(x), f = x - i, star = lnStarForStillDisc(r), out = new Float32Array(3 * ABOVE.length);
  for (let b = 0; b < BINS; b++) {
    const kelvin = Math.exp(star + BIN0 + b * BIN), light = bands.channels.map(c => c.reduce((s, [um, w]) => s + w * radiance(kelvin, um, bands.z), 0));
    for (let a = 0; a < ABOVE.length; a++) { const s = share(i, a, b) * (1 - f) + share(i + 1, a, b) * f; for (let k = 0; k < 3; k++) out[3 * a + k]! += s * light[k]!; }
  }
  return succeeded(out);
}
export function farAt(r: HoleDisc, bands: Bands, sine: number): Result<[number, number, number], FarDiscFault> {
  const light = farLight(r, bands);
  if (!light.ok) return light;
  const all = light.value, deg = Math.asin(Math.min(Math.abs(sine), 1)) * 180 / Math.PI, up = ABOVE.findIndex(a => a >= deg), i = up < 0 ? ABOVE.length - 1 : Math.max(up, 1), f = Math.min(Math.max((deg - ABOVE[i - 1]!) / (ABOVE[i]! - ABOVE[i - 1]!), 0), 1);
  return succeeded([0, 1, 2].map(k => all[3 * (i - 1) + k]! * (1 - f) + all[3 * i + k]! * f) as [number, number, number]);
}
