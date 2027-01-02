// source: cloud/stars-look-3 stars-close/star.py (Table)
import type { JobSource } from '../../../../engine/run/jobs/queue';
import { atmosphere, atmosphereSteps, LAM, ANGLE_COSINES } from '../atmosphere';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { SunLaws } from '../../../../makers/cosmos/magnetism/star/sun-rows';

export interface SurfaceAsk { teff: number; logg: number; feh: number; elements?: import('../../../../universe/elements').Inventory }
export interface SurfaceLight { light: Float32Array }
export const starLight = {
  id: 'star-light', jobs: { surface: {
    estimateMs: 800, sliceMs: () => 8, remember: true, keep: 'star-light-1',
    run: (r: SurfaceAsk): SurfaceLight => ({ light: Float32Array.from(atmosphere(r.teff, r.logg, r.elements ?? r.feh).light) }),
    *steps(r: SurfaceAsk): Generator<void, SurfaceLight> {
      const made = yield* atmosphereSteps(r.teff, r.logg, r.elements ?? r.feh);
      return { light: Float32Array.from(made.light) };
    },
  } },
} satisfies JobSource;
export const SURFACES = 14, ANGLES = ANGLE_COSINES.length;
const to = (x: number, n: number) => Math.round(x * 10 ** n) / 10 ** n;
export function surfacesOf(laws: SunLaws, logg: number, feh = 0, elements?: SurfaceAsk['elements']): SurfaceAsk[] {
  const T = laws.teff, low = 1 / Math.max(Math.min(laws.tu, T * .62) * .96, 250), high = 1 / (T * 1.3), g = to(Math.min(Math.max(logg, -.5), 9), 2);
  return Array.from({ length: SURFACES }, (_, i) => ({ teff: to(1 / (high + (low - high) * i / (SURFACES - 1)), 1), logg: g, ...elements && { elements }, feh: to(Math.min(Math.max(feh, -4), .5), 2) }));
}
function sample(um: number, weight: number) {
  let a = 0, b = LAM.length - 1;
  if (um <= LAM[a]!) b = a;
  else if (um >= LAM[b]!) a = b;
  while (b - a > 1) { const c = a + b >> 1; if (LAM[c]! <= um) a = c; else b = c; }
  const fraction = a === b ? 0 : (um - LAM[a]!) / (LAM[b]! - LAM[a]!);
  return { low: a * ANGLES, high: b * ANGLES, fraction, weight };
}
// source: cloud/stars-look-3 stars-close/star.py `visible`, the whole curve of the eye is summed; a node of a band speaks for the slice around it, as the bands of titanium oxide are narrower than a slice
const SLICE_STEPS = 24;
function slices(channel: Bands['channels'][number], z: number) {
  const um = channel.map(([at]) => at / (1 + z)), last = um.length - 1;
  return channel.flatMap(([, weight], i) => {
    const below = i ? (um[i]! - um[i - 1]!) / 2 : last ? (um[1]! - um[0]!) / 2 : 0, above = i < last ? (um[i + 1]! - um[i]!) / 2 : below;
    return below + above ? Array.from({ length: SLICE_STEPS }, (_, k) => sample(um[i]! - below + (below + above) * (k + .5) / SLICE_STEPS, weight / SLICE_STEPS)) : [sample(um[i]!, weight)];
  });
}
export function lightTable(all: readonly SurfaceLight[], bands: Bands): Float32Array {
  const out = new Float32Array(all.length * ANGLES * 4);
  for (let c = 0; c < 3; c++) {
    const samples = slices(bands.channels[c]!, bands.z);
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
export function atAngle(table: ArrayLike<number>, asks: readonly SurfaceAsk[], kelvin: number, angleIndex: number, channel: number): number {
  const x0 = 1 / asks[0]!.teff, dx = (1 / asks[asks.length - 1]!.teff - x0) / (asks.length - 1);
  const u = Math.min(Math.max((1 / kelvin - x0) / dx, 0), asks.length - 1.000001), i = Math.floor(u), fu = u - i;
  return table[4 * (i * ANGLES + angleIndex) + channel]! * (1 - fu) + table[4 * ((i + 1) * ANGLES + angleIndex) + channel]! * fu;
}

export const overDisc = (all: readonly SurfaceLight[], asks: readonly SurfaceAsk[], kelvin: number, bands: Bands): Float32Array => overMeanDisc(lightTable(all, bands), asks, kelvin);

export function overMeanDisc(table: Float32Array, asks: readonly SurfaceAsk[], kelvin: number): Float32Array {
  const t = table.slice(), n = 400;
  for (let c = 0; c < 3; c++) {
    const col = ANGLE_COSINES.map((_, j) => atAngle(t, asks, kelvin, j, c));
    let mean = 0;
    for (let i = 0; i < n; i++) {
      const mu = (i + .5) / n;
      let j = 0; while (j < ANGLES - 2 && ANGLE_COSINES[j + 1]! <= mu) j++;
      const fm = Math.min(Math.max((mu - ANGLE_COSINES[j]!) / (ANGLE_COSINES[j + 1]! - ANGLE_COSINES[j]!), 0), 1);
      mean += 2 * mu / n * Math.exp(col[j]! * (1 - fm) + col[j + 1]! * fm);
    }
    const l = Math.log(mean);
    for (let i = c; i < t.length; i += 4) t[i]! -= l;
  }
  return t;
}
