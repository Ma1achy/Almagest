// source: cloud/rings-ice-2 ringrecord.py; planet radii
import { Dice } from '../../core/random/dice';
import { LAM, type Sums } from '../../engine/light/visible-bands';
import { AU, G, SUN_KG } from '../../universe/systems/record';
import { interp } from '../../core/math/table';
import { noise, step } from './systems';

/** What the laws need of the planet: pull times mass (m3 s-2), radius (m), its bulge J2, distance (m) and mass (kg) of its star, tilt of its pole to that of its orbit (deg). */
export interface Host { gm: number; radiusM: number; j2: number; starM: number; starKg: number; tilt: number }
export interface TiltedRing {
    a0: number; a1: number;
    depth: number; rough: number; seed: number; gaps?: readonly (readonly [from: number, to: number])[];
    colour: readonly [number, number, number]; dust: number;
    way: 1 | -1;
    plane: 'equator' | 'laplace' | 'free'; incl?: number; node?: number;
    ecc?: number; peri?: number;
    thick?: number;
    clump?: number;   shade?: number;
}
export interface Tilted { host: Host; rings: readonly TiltedRing[] }
export const TILT_ROWS = 400, TILT_TEXELS = 3;
const RAD = Math.PI / 180;
/** Where the planet's bulge and its star pull equally hard: r_L^5 = J2 R^2 a^3 (M / M of the star) (Tremaine, Touma and Namouni 2009). Moons inside add to J2. */
export const laplaceRadius = (h: Host) => (h.j2 * (h.starM / h.radiusM) ** 3 * h.gm / (G * h.starKg)) ** .2;
/** Angle from the equator of the plane a ring settles into, deg: sin 2i = (r/r_L)^5 / 2 sin 2(tilt - i). For a tilt under 90. */
export function laplaceTilt(h: Host, a: number): number { const b = .5 * (a / laplaceRadius(h)) ** 5, e = h.tilt * RAD; return .5 * Math.atan2(b * Math.sin(2 * e), 1 + b * Math.cos(2 * e)) / RAD; }
/** Radians a second round the planet. */
export const orbitRate = (h: Host, a: number) => Math.sqrt(h.gm / (a * h.radiusM) ** 3);
/** How fast the node falls back and the long axis moves on, rad/s, by the bulge (first order in J2). */
export function turning(h: Host, a: number, incl = 0, ecc = 0): [node: number, peri: number] { const k = 1.5 * h.j2 * orbitRate(h, a) / (a * (1 - ecc ** 2)) ** 2, i = incl * RAD; return [-k * Math.cos(i), k * (2 - 2.5 * Math.sin(i) ** 2)]; }
function ringlets(r: TiltedRing): (a: number) => number {
  const n = 4000, wide = r.a1 - r.a0, e = .012 * wide, x = Array.from({ length: n }, (_, i) => r.a0 + wide * i / (n - 1));
  const y = x.map(a => { let t = r.depth * Math.exp(r.rough * noise((a - r.a0) / (wide / 9), r.seed, 7, .72)) * step(a, r.a0 + 3 * e, e) * step(-a, -r.a1 + 3 * e, e); for (const [from, to] of r.gaps ?? []) t *= 1 - .995 * step(a, from, .002) * step(-a, -to, .002); return t; });
  return a => interp(a, x, y);
}
/** A colour of the old screen as a spectrum at .44, .54 and .62 um, straight lines between: white is even, and the eye sees the same colour under sunlight. */
const SPECTRUM = [[.06708, -.16759, 1.10051], [-.20686, 1.3485, -.14164], [.96174, -.06155, .09981]] as const;
export function reflects(rgb: readonly number[], sums: Sums): [number, number, number] {
  const s = SPECTRUM.map(m => m[0] * rgb[0]! + m[1] * rgb[1]! + m[2] * rgb[2]!), l = LAM.map(x => interp(x, [.44, .54, .62], s)); return sums.channels.map(c => c.reduce((a, w, i) => a + w * l[i]!, 0)) as [number, number, number];
}
export function tiltRows(h: Host, r: TiltedRing, sums: Sums, seconds = 0): Float32Array<ArrayBuffer> {
  const out = new Float32Array(TILT_ROWS * 4 * TILT_TEXELS), deep = ringlets(r), g = new Dice(r.shade ?? r.seed), knots = Array.from({ length: 40 }, () => .04 * g.normal()), at = knots.map((_, i) => r.a0 + (r.a1 - r.a0) * i / 39), mid = .5 * (r.a0 + r.a1), [node, peri] = turning(h, mid, r.incl ?? 0, r.ecc ?? 0);
  for (let i = 0; i < TILT_ROWS; i++) {
    const a = r.a0 + (r.a1 - r.a0) * i / (TILT_ROWS - 1), tip = r.plane === 'laplace' ? laplaceTilt(h, a) * RAD : r.plane === 'free' ? (r.incl ?? 0) * RAD : 0, n = r.plane === 'free' ? (r.node ?? 0) * RAD + node * seconds : 0, w = (r.peri ?? 0) * RAD + peri * seconds, u = interp(a, at, knots), e = r.ecc ?? 0;
    out.set([Math.sin(tip) * Math.cos(n), Math.sin(tip) * Math.sin(n), Math.cos(tip), deep(a), ...reflects(r.colour.map(c => Math.min(Math.max(c * (1 + u), .01), .97)), sums), r.dust, r.thick ?? 0, e * Math.cos(w), e * Math.sin(w), r.clump ?? 0], 12 * i);
  }
  return out;
}
export const SATURN: Host = { gm: 3.7931e16, radiusM: 60268e3, j2: .0162907, starM: 9.58 * AU, starKg: SUN_KG, tilt: 26.7 }, WARM: Host = { ...SATURN, starM: .15 * AU, tilt: 48 };
/** Mean time until a piece of one stream is hit by the other, s, and the speed (m/s). `tau`: depth of the other; `angle` between the two orbits, deg; `half`: half thickness, m, where they share a plane. Crossing planes: two passes an orbit, each hit with chance tau / cos(angle/2). */
export function streamLife(h: Host, a: number, tau: number, angle = 180, half = 10): [seconds: number, speed: number] {
  const v = orbitRate(h, a) * a * h.radiusM, T = 2 * Math.PI / orbitRate(h, a), x = angle * RAD / 2, vr = 2 * v * Math.sin(x), s = Math.sin(Math.min(angle, 180 - angle) * RAD) * a * h.radiusM / 4, flat = angle > 179.9 || angle < .1 || s < half;
  return [flat ? 2 * half / Math.max(tau * vr, 1e-300) : T / (2 * -Math.expm1(-tau / Math.cos(x))), vr];
}
const LEFT = Math.exp(-5 * 3600 / streamLife(SATURN, 1.85, .8, 150, 5)[0]);
export const TILTED = {
  'retro-warped': [{ a0: 1.38, a1: 2.35, depth: .9, rough: .5, seed: 3, gaps: [[1.83, 1.86]], colour: [.36, .29, .215], dust: .03, way: -1, plane: 'laplace', clump: .12 }, { a0: 2.42, a1: 5.3, depth: .42, rough: .55, seed: 5, shade: 4, gaps: [[3.02, 3.08], [4.3, 4.34]], colour: [.42, .345, .26], dust: .10, way: -1, plane: 'laplace', clump: .30 }],
  'two-ways': [{ a0: 1.45, a1: 1.92, depth: .16, rough: .5, seed: 7, colour: [.62, .58, .52], dust: .25, way: 1, plane: 'equator', clump: .75 }, { a0: 2.5, a1: 2.95, depth: .12, rough: .5, seed: 9, colour: [.50, .40, .30], dust: .3, way: -1, plane: 'free', incl: 31, node: -70, ecc: .10, peri: 30, clump: .85 }],
  'dense-cross': [{ a0: 1.55, a1: 2.15, depth: .9 * LEFT, rough: .5, seed: 3, gaps: [[1.83, 1.85]], colour: [.66, .61, .53], dust: .05, way: 1, plane: 'equator', clump: .10 }, { a0: 1.55, a1: 2.15, depth: .8 * LEFT, rough: .5, seed: 5, colour: [.62, .56, .47], dust: .05, way: -1, plane: 'free', incl: 30, node: 100, clump: .10 }],
} as const satisfies Record<string, readonly TiltedRing[]>;
