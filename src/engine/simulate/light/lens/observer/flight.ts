// source: moving-observer study observer.py, warp.py; GPU twin: observer.wgsl
import type { Vector3 } from '../path';
export interface Switches { aberration: number; colour: number; beaming: number; delay: number }
export const ALL: Switches = { aberration: 1, colour: 1, beaming: 1, delay: 1 };
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export function toStars(d: readonly number[], beta: readonly number[]): { dir: Vector3; g: number; properSecondsPerRestSecond: number } {
  const v = Math.sqrt(dot(beta, beta)); if (v < 1e-300) return { dir: [...d] as Vector3, g: 1, properSecondsPerRestSecond: 1 };
  const properSecondsPerRestSecond = Math.sqrt((1 - v) * (1 + v));
  const ga = 1 / properSecondsPerRestSecond, ax = beta.map(b => b / v), mu = dot(d, ax), h = ((d[0]! - ax[0]!) ** 2 + (d[1]! - ax[1]!) ** 2 + (d[2]! - ax[2]!) ** 2) / 2, g = 1 / (ga * (1 - v + v * h)), k = (ga - 1) * mu - ga * v;
  return { dir: [0, 1, 2].map(i => (d[i]! + k * ax[i]!) * g) as Vector3, g, properSecondsPerRestSecond };
}
export function toShip(n: readonly number[], beta: readonly number[]): { dir: Vector3; g: number } { const { dir, g } = toStars(n, beta.map(b => -b)); return { dir, g: 1 / g }; }
export function observerRows(beta: readonly number[], s: Switches = ALL, left?: number): number[] {
  const v = Math.sqrt(dot(beta, beta)), ax = v > 0 ? beta.map(b => b / v) : [1, 0, 0], w = v * s.aberration, short = s.aberration === 1 && left !== undefined ? left : 1 - w, ga = 1 / Math.sqrt(short * (2 - short)), own = left ?? 1 - v;
  return [...ax, w, short, ga, ga * w, 0, s.aberration, s.colour, s.beaming, s.delay, ...beta, 1 / Math.sqrt(own * (2 - own))];
}
export function sentWhen(x0: readonly number[], v: readonly number[], t: number, x: readonly number[]): number { const r = [0, 1, 2].map(i => x[i]! - x0[i]! - v[i]! * t), a = 1 - dot(v, v), b = dot(r, v); return t - (b + Math.sqrt(b * b + a * dot(r, r))) / a; }
export const rocket = (tau: number, a: number) => { const s = Math.sinh(a * tau), c = Math.cosh(a * tau); return { t: s / a, way: (c - 1) / a, speed: s / c, gamma: c }; };

const shape = (r: number, R: number, s: number) => (Math.tanh(s * (r + R)) - Math.tanh(s * (r - R))) / (2 * Math.tanh(s * R));
const slope = (r: number, R: number, s: number) => s * (1 / Math.cosh(Math.min(s * (r + R), 300)) ** 2 - 1 / Math.cosh(Math.min(Math.abs(s * (r - R)), 300)) ** 2) / (2 * Math.tanh(s * R));
export function warpRay(d: readonly number[], v: number, at: readonly number[] = [0, 0, 0], R = 1, s = 8, dark = 1e4): { dir: Vector3; g: number } {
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
export function warpTable(v: number, n = 1024): Float32Array<ArrayBuffer> {
  const out = new Float32Array(2 * n);
  for (let k = 0; k < n; k++) { const a = Math.PI * k / (n - 1), q = warpRay([Math.cos(a), Math.sin(a), 0], v); out[2 * k] = Math.atan2(q.dir[1], q.dir[0]); out[2 * k + 1] = q.g < 1e-3 ? 0 : q.g; }
  return out;
}
