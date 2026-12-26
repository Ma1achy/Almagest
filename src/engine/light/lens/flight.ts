/**
 * An eye that moves: one rule of frequency for all light. Ported line by line from the studies of the moving observer (observer.py, warp.py); on the chip engine/light/lens/shaders/observer.wgsl, taken over whole. Directions point from the eye to the source.
 *   g = frequency seen / sent;   surface brightness at a frequency: g^3 I(frequency / g);   a point: that times the sky it covers seen over sent, 1 / g^2.
 * The switches are blends in that one rule: `aberration` moves directions, `colour` slides the spectrum, `beaming` scales all light by g^4.
 */
import type { V3 } from './path';
export interface Switches { aberration: number; colour: number; beaming: number; delay: number }
export const ALL: Switches = { aberration: 1, colour: 1, beaming: 1, delay: 1 };
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
/** A direction in the ship: where that is among the stars, and g. `beta`: the ship's velocity among the stars, of light's. */
export function toStars(d: readonly number[], beta: readonly number[]): { dir: V3; g: number } {
  const v = Math.sqrt(dot(beta, beta)); if (v < 1e-300) return { dir: [...d] as V3, g: 1 };
  const ga = 1 / Math.sqrt((1 - v) * (1 + v)), ax = beta.map(b => b / v), mu = dot(d, ax), h = ((d[0]! - ax[0]!) ** 2 + (d[1]! - ax[1]!) ** 2 + (d[2]! - ax[2]!) ** 2) / 2, g = 1 / (ga * (1 - v + v * h)), k = (ga - 1) * mu - ga * v;
  return { dir: [0, 1, 2].map(i => (d[i]! + k * ax[i]!) * g) as V3, g };
}
/** The other way: a direction among the stars, seen from the ship. */
export function toShip(n: readonly number[], beta: readonly number[]): { dir: V3; g: number } { const { dir, g } = toStars(n, beta.map(b => -b)); return { dir, g: 1 / g }; }
/** Struct Observer of observer.wgsl. `left`: 1 - speed, where the speed is too near 1 for its difference to be taken here. */
export function observerRows(beta: readonly number[], s: Switches = ALL, left?: number): number[] {
  const v = Math.sqrt(dot(beta, beta)), ax = v > 0 ? beta.map(b => b / v) : [1, 0, 0], w = v * s.aberration, short = s.aberration === 1 && left !== undefined ? left : 1 - w, ga = 1 / Math.sqrt(short * (2 - short)), own = left ?? 1 - v;
  return [...ax, w, short, ga, ga * w, 0, s.aberration, s.colour, s.beaming, s.delay, ...beta, 1 / Math.sqrt(own * (2 - own))];
}
/** When the light now at (t, x) left a thing at x0 + v t: the earlier root. c = 1. */
export function sentWhen(x0: readonly number[], v: readonly number[], t: number, x: readonly number[]): number { const r = [0, 1, 2].map(i => x[i]! - x0[i]! - v[i]! * t), a = 1 - dot(v, v), b = dot(r, v); return t - (b + Math.sqrt(b * b + a * dot(r, r))) / a; }
/** Constant thrust from rest by the ship's own clock: the stars' time, way, speed, gamma. */
export const rocket = (tau: number, a: number) => { const s = Math.sinh(a * tau), c = Math.cosh(a * tau); return { t: s / a, way: (c - 1) / a, speed: s / c, gamma: c }; };

// ---- a warp bubble (Alcubierre): made up, it needs energy below none. ds2 = -dt2 + (dx - v f dt)2 + dy2 + dz2, f = 1 inside and 0 outside; the light is traced exactly.
const shape = (r: number, R: number, s: number) => (Math.tanh(s * (r + R)) - Math.tanh(s * (r - R))) / (2 * Math.tanh(s * R));
const slope = (r: number, R: number, s: number) => s * (1 / Math.cosh(Math.min(s * (r + R), 300)) ** 2 - 1 / Math.cosh(Math.min(Math.abs(s * (r - R)), 300)) ** 2) / (2 * Math.tanh(s * R));
/** Backwards from an eye at the bubble's middle, at a speed v that does not change (any number of light's), along d; x is the way of flight. g 0: nothing arrives. `at`: another place of the eye, bubble radii. */
export function warpRay(d: readonly number[], v: number, at: readonly number[] = [0, 0, 0], R = 1, s = 8, dark = 1e4): { dir: V3; g: number } {
  let t = 0, y = [...at, -d[0]!, -d[1]!, -d[2]!]; const reach = R + 14 / s;
  const f = (t: number, y: number[]) => { const X = y[0]! - v * t, r = Math.sqrt(X * X + y[1]! ** 2 + y[2]! ** 2) + 1e-12, w = Math.sqrt(y[3]! ** 2 + y[4]! ** 2 + y[5]! ** 2), k = -v * y[3]! * slope(r, R, s) / r; return { r, o: [y[3]! / w + v * shape(r, R, s), y[4]! / w, y[5]! / w, k * X, k * y[1]!, k * y[2]!] }; };
  for (let n = 0; n < 60000; n++) {
    const { r, o: a } = f(t, y), w = Math.sqrt(y[3]! ** 2 + y[4]! ** 2 + y[5]! ** 2); if (w > dark) return { dir: [0, 0, 0], g: 0 };
    if (r > reach && ((y[0]! - v * t) * (y[3]! / w - v) + y[1]! * y[4]! / w + y[2]! * y[5]! / w < 0 || r > 60 * R)) break;
    const h = -(.07 / s + .06 * Math.abs(r - R)) / (1 + v), on = (k: number[], q: number) => y.map((x, i) => x + q * k[i]!), b = f(t + h / 2, on(a, h / 2)).o, c = f(t + h / 2, on(b, h / 2)).o, e = f(t + h, on(c, h)).o;
    y = y.map((x, i) => x + h / 6 * (a[i]! + 2 * b[i]! + 2 * c[i]! + e[i]!)); t += h;
  }
  const w = Math.sqrt(y[3]! ** 2 + y[4]! ** 2 + y[5]! ** 2); return { dir: [-y[3]! / w, -y[4]! / w, -y[5]! / w], g: 1 / w };
}
/** The view from the bubble's middle is round about the way of flight: entry k, at the angle pi k / (n - 1) from it, holds the angle on the sky and g. For round_view of observer.wgsl. */
export function warpTable(v: number, n = 1024): Float32Array<ArrayBuffer> {
  const out = new Float32Array(2 * n);
  for (let k = 0; k < n; k++) { const a = Math.PI * k / (n - 1), q = warpRay([Math.cos(a), Math.sin(a), 0], v); out[2 * k] = Math.atan2(q.dir[1], q.dir[0]); out[2 * k + 1] = q.g < 1e-3 ? 0 : q.g; }
  return out;
}
/** Its twin of round_view, for one direction. */
export function warpSeen(tab: Float32Array, d: readonly number[], axis: readonly number[]): { dir: V3; g: number } | null {
  const n = tab.length / 2 - 1, mu = dot(d, axis), s = d.map((x, i) => x - mu * axis[i]!), q = Math.sqrt(dot(s, s)), x = Math.atan2(q, mu) / Math.PI * n, i = Math.min(Math.floor(x), n - 1), f = x - i, a = tab[2 * i]! * (1 - f) + tab[2 * i + 2]! * f, g = tab[2 * i + 1]! * (1 - f) + tab[2 * i + 3]! * f;
  return g < 1e-3 ? null : { dir: axis.map((e, k) => Math.cos(a) * e + Math.sin(a) * s[k]! / Math.max(q, 1e-12)) as V3, g };
}
