/**
 * The light of a star's surface by its temperature there and the angle to the eye, for the picture's own bands: `Table` of cloud/stars-look-3 (stars-close/star.py).
 * Fourteen surfaces (atmosphere.ts), even in 1/T from the umbra's to 1.3 times the star's own; each is one job of the shared crew, kept between visits.
 */
import type { JobSource } from '../../../engine/jobs';
import { atmosphere, atmosphereSteps, LAM, MU } from '../atmosphere';
import type { Bands } from '../../../core/light/bands';
import type { SunLaws } from '../../../makers/field/star/sun-rows';

export interface SurfaceAsk { /** K, to a tenth */ teff: number; /** log10 cm s-2, to a hundredth */ logg: number; feh: number; elements?: import('../../../universe/elements').Inventory }
export interface SurfaceLight { light: Float32Array }
export const starLight = {
  id: 'star-light', jobs: { surface: {
    estimateMs: 800, remember: true, keep: 'star-light-1',
    run: (r: SurfaceAsk): SurfaceLight => ({ light: Float32Array.from(atmosphere(r.teff, r.logg, r.elements ?? r.feh).light) }),
    *steps(r: SurfaceAsk): Generator<void, SurfaceLight> {
      const made = yield* atmosphereSteps(r.teff, r.logg, r.elements ?? r.feh);
      return { light: Float32Array.from(made.light) };
    },
  } },
} satisfies JobSource;
export const SURFACES = 14, ANGLES = MU.length;
const to = (x: number, n: number) => Math.round(x * 10 ** n) / 10 ** n;
/** The surfaces a star needs, hottest first, even in 1/T. */
export function surfacesOf(laws: SunLaws, logg: number, feh = 0, elements?: SurfaceAsk['elements']): SurfaceAsk[] {
  const T = laws.teff, low = 1 / Math.max(Math.min(laws.tu, T * .62) * .96, 250), high = 1 / (T * 1.3), g = to(Math.min(Math.max(logg, -.5), 9), 2);
  return Array.from({ length: SURFACES }, (_, i) => ({ teff: to(1 / (high + (low - high) * i / (SURFACES - 1)), 1), logg: g, ...elements && { elements }, feh: to(Math.min(Math.max(feh, -4), .5), 2) }));
}
/** Light at one wavelength, um: straight between the solver's, as the study reads it; past its ends as the ends. */
function sample(um: number, weight: number) {
  let a = 0, b = LAM.length - 1;
  if (um <= LAM[a]!) b = a;
  else if (um >= LAM[b]!) a = b;
  while (b - a > 1) { const c = a + b >> 1; if (LAM[c]! <= um) a = c; else b = c; }
  const fraction = a === b ? 0 : (um - LAM[a]!) / (LAM[b]! - LAM[a]!);
  return { low: a * ANGLES, high: b * ANGLES, fraction, weight };
}
/** ln of the light in each channel, over the light of `centre` straight on: [surface][angle] in fours. One erg s-1 cm-2 Hz-1 is the same share in any unit, so no unit enters. */
export function lightTable(all: readonly SurfaceLight[], bands: Bands): Float32Array {
  const out = new Float32Array(all.length * ANGLES * 4);
  for (let c = 0; c < 3; c++) {
    const samples = bands.channels[c]!.map(([um, weight]) => sample(um / (1 + bands.z), weight));
    for (let i = 0; i < all.length; i++) {
      const { light } = all[i]!;
      for (let m = 0; m < ANGLES; m++) {
        let sum = 0;
        for (let j = 0; j < samples.length; j++) {
          const { low, high, fraction, weight } = samples[j]!;
          sum += weight * (light[low + m]! * (1 - fraction) + light[high + m]! * fraction);
        }
        out[4 * (i * ANGLES + m) + c] = Math.log(Math.max(sum, 1e-37));
      }
    }
  }
  return out;
}
/** Twin of the shader's reading: ln of the light at a temperature and an angle, straight in 1/T and between the angles. */
export function readLight(table: ArrayLike<number>, asks: readonly SurfaceAsk[], kelvin: number, mu: number, channel: number): number {
  const x0 = 1 / asks[0]!.teff, dx = (1 / asks[asks.length - 1]!.teff - x0) / (asks.length - 1), u = Math.min(Math.max((1 / kelvin - x0) / dx, 0), asks.length - 1.000001), i = Math.floor(u), fu = u - i;
  let j = 0; while (j < ANGLES - 2 && MU[j + 1]! <= mu) j++;
  const fm = Math.min(Math.max((mu - MU[j]!) / (MU[j + 1]! - MU[j]!), 0), 1), v = (a: number, b: number) => table[4 * (a * ANGLES + b) + channel]!;
  return (v(i, j) * (1 - fu) + v(i + 1, j) * fu) * (1 - fm) + (v(i, j + 1) * (1 - fu) + v(i + 1, j + 1) * fu) * fm;
}

export function overDisc(all: readonly SurfaceLight[], asks: readonly SurfaceAsk[], kelvin: number, bands: Bands): Float32Array {
  const t = lightTable(all, bands), n = 400;
  for (let c = 0; c < 3; c++) { let mean = 0; for (let i = 0; i < n; i++) { const mu = (i + .5) / n; mean += 2 * mu / n * Math.exp(readLight(t, asks, kelvin, mu, c)); } const l = Math.log(mean); for (let i = c; i < t.length; i += 4) t[i]! -= l; }
  return t;
}
