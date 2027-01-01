import * as det from '../../../math/det';
import { planckWeight } from '../planck';
import { observer as eye, xyzToRgb as rgb } from '../cie';
import { BoundedMap } from '../../../memory/cache';
// source: Kubelka-Munk two-stream slab; cloud/living-places adea8756b
// source: ESTIMATE, smooth fits from memory of PROSPECT tables
import type { Vector3 } from '../../../math/vec';
const sat = (x: number) => Math.min(1, Math.max(0, x));
type MicrogramsPerCm2 = number;
type UnitInterval = number;
export interface Pigment {
  chl: MicrogramsPerCm2;
  car: MicrogramsPerCm2;
  ant: MicrogramsPerCm2;
  brown: UnitInterval;
  body?: number;
  dusk?: UnitInterval;
}
const G = (l: number, m: number, s: number) => det.exp(-0.5 * det.whole(((l - m) / s), 2));
export function absorb(p: Pigment, wavelengthNm: number): number {
  const chl = 0.055 * G(wavelengthNm, 432, 30) + 0.034 * G(wavelengthNm, 478, 20) + 0.0105 + 0.019 * sat((wavelengthNm - 562) / 60) * sat((702 - wavelengthNm) / 22)
    + 0.010 * G(wavelengthNm, 645, 12)
    + 0.026 * G(wavelengthNm, 676, 12)
    - 0.0100 * sat((wavelengthNm - 688) / 26),
    car = 0.110 * G(wavelengthNm, 448, 28) + 0.070 * G(wavelengthNm, 484, 15),
    ant = 0.045 * G(wavelengthNm, 540, 32) + 0.012 * G(wavelengthNm, 470, 40);
  return Math.max(0, p.chl * chl) + p.car * car + p.ant * ant + p.brown * 5.2 * det.exp(-(wavelengthNm - 400) / 115) + 0.02 + (p.dusk ?? 0) * (1.1 - 0.25 * G(wavelengthNm, 700, 40));
}
export function slab(
  p: Pigment,
  wavelengthNm: number): [number, number] {
    const S = p.body ?? 0.6, K = absorb(p, wavelengthNm) * 2.85, a = 1 + K / S, b = Math.sqrt(a * a - 1), x = b * S;
    if (x < 1e-6) return [S / (1 + S), 1 / (1 + S)];
    const sh = det.sinh(x), ch = det.cosh(x), q = a * sh + b * ch;
    return [sh / q, b / q];
  }
export { eye };
export const planckWeightNm = (l: number, T: number) => planckWeight(l / 1000, T);
interface SeenStar { readonly steps: readonly { readonly nm: number; readonly seen: Vector3 }[]; readonly white: Vector3 }
// source: OURS, the leaves of a world stand under one star, and a choice of worlds names a few tens
const stars = new BoundedMap<number, SeenStar>(64);
const seenStar = (T: number) => stars.getOrMake(T, () => {
  const steps = Array.from({ length: 66 }, (_, i) => { const nm = 395 + 5 * i, s = planckWeightNm(nm, T); return { nm, seen: eye(nm).map(e => e * s) as Vector3 }; });
  const whole: Vector3 = [0, 0, 0];
  for (const { seen } of steps) for (let i = 0; i < 3; i++) whole[i]! += seen[i]!;
  return { steps, white: rgb(whole) };
});
export function colour(
  f: (l: number) => number,
  T = 5800): Vector3 {
    const a: [number, number, number] = [0, 0, 0], { steps, white: d } = seenStar(T);
    for (const { nm, seen } of steps) { const v = f(nm); for (let i = 0; i < 3; i++) a[i]! += seen[i]! * v; }
    const c = rgb(a);
    return [Math.max(c[0] / d[0], 0.002), Math.max(c[1] / d[1], 0.002), Math.max(c[2] / d[2], 0.002)];
  }
export const leafColour = (p: Pigment, T = 5800): { refl: Vector3; tran: Vector3 } => ({ refl: colour(l => slab(p, l)[0] + 0.012, T), tran: colour(l => slab(p, l)[1], T) });
export function season(
  p: Pigment,
  autumn: number,
  red: number): Pigment {
    const a = sat(autumn), g = det.pow((1 - sat(a * 1.5)), 1.6);
    return { ...p, chl: p.chl * g + 0.4, car: p.car * (1 - 0.45 * a), ant: p.ant + red * 26 * sat(a * 2.2) * (1 - 0.5 * sat(a * 2 - 1)), brown: p.brown + 0.75 * det.pow(sat(a * 2 - 0.9), 1.5) };
  }
