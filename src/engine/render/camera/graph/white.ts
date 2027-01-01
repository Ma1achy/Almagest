import { CONE_XYZ } from '../../../../core/physics/light/filters/cones';
import { REC709_LUMA } from '../../../../core/physics/light/srgb.twin';
import type { Kelvin } from '../../../../core/units';
import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';

type Mat3 = readonly (readonly number[])[];
const times = (a: Mat3, b: Mat3) => a.map(r => b[0]!.map((_, j) => r.reduce((s, v, k) => s + v*b[k]![j]!, 0)));
const apply = (a: Mat3, v: readonly number[]) => a.map(r => r.reduce((s, x, i) => s + x*v[i]!, 0));
type Triple = readonly [number, number, number];
type Square = readonly [Triple, Triple, Triple];
export function inverse(m: Square | Mat3): Mat3 {
  const [[a, b, c], [d, e, f], [g, h, i]] = m as Square;
  const A = e*i-f*h, B = f*g-d*i, C = d*h-e*g, det = a*A+b*B+c*C;
  return [[A, c*h-b*i, b*f-c*e], [B, a*i-c*g, c*d-a*f], [C, b*g-a*h, a*e-b*d]].map(r => r.map(x => x/det));
}
const BRADFORD: Square = [[.8951, .2664, -.1614], [-.7502, 1.7135, .0367], [.0389, -.0685, 1.0296]];
export const LUMA: readonly [number, number, number] = [REC709_LUMA[0]!, REC709_LUMA[1]!, REC709_LUMA[2]!];
export const RGB_XYZ: Square = [[.4123908, .3575843, .1804808], LUMA, [.0193308, .1191948, .9505322]];

/** Planckian locus, Kim et al. (2002) cubic fit, 1667-25000 K. */
export function planckXyz(kelvin: number) {
  const t = 1000/kelvin;
  const x = kelvin < 4000 ? ((-.2661239*t-.2343589)*t+.8776956)*t+.17991 : ((-3.0258469*t+2.1070379)*t+.2226347)*t+.24039;
  const y = kelvin < 2222 ? ((-1.1063814*x-1.3481102)*x+2.18555832)*x-.20219683
    : kelvin < 4000 ? ((-.9549476*x-1.37418593)*x+2.09137015)*x-.16748867
    : ((3.081758*x-5.8733867)*x+3.75112997)*x-.37001483;
  return [x/y, 1, (1-x-y)/y];
}

export type White = Kelvin | 'screen' | { card: readonly [number, number, number] };
export function lookMatrix(white: White): number[][] {
  const screen = apply(RGB_XYZ, [1, 1, 1]), from = apply(BRADFORD, typeof white === 'number' ? planckXyz(white) : screen), to = apply(BRADFORD, screen);
  const gain = [0, 1, 2].map(i => [0, 1, 2].map(j => i === j ? to[i]!/from[i]! : 0));
  const xyz = times(inverse(BRADFORD), times(gain, times(BRADFORD, CONE_XYZ)));
  const m = times(inverse(RGB_XYZ), xyz);
  if (typeof white === 'object') {
    const own = m.map(r => r.reduce((t, v, c) => t + v*white.card[c]!, 0)), light = own.reduce((t, v, i) => t + v*LUMA[i]!, 0);
    m.forEach((r, i) => r.forEach((v, c) => { r[c] = v*light/own[i]!; }));
  }
  const y = m.reduce((s, r, i) => s + LUMA[i]!*r.reduce((a, b) => a+b, 0), 0);
  return m.map(r => r.map(v => v/y));
}

// source: measured on accepted galaxy look (K)
export const SUNLIGHT = 5772, STARLIGHT = 4400;

export const whiteAsked = (o: ObsState): Kelvin | undefined => ({
  sunlight: SUNLIGHT,
  starlight: STARLIGHT,
  kelvin: Math.min(25000, Math.max(1700, o.whiteKelvin ?? SUNLIGHT)),
  auto: undefined })[o.whiteBalance ?? 'auto'];

export function rebalance(from: number, to: number): number[][] {
  const a = apply(BRADFORD, planckXyz(from)), b = apply(BRADFORD, planckXyz(to));
  const gain = [0, 1, 2].map(i => [0, 1, 2].map(j => i === j ? a[i]!/b[i]! : 0));
  const m = times(inverse(RGB_XYZ), times(inverse(BRADFORD), times(gain, times(BRADFORD, RGB_XYZ))));
  const y = m.reduce((s, r, i) => s + LUMA[i]!*r.reduce((p, q) => p+q, 0), 0);
  return m.map(r => r.map(v => v/y));
}
