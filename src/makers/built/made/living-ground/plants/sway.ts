// source: cloud/buildings 18d744f11 living-ground/sway.ts
import { BODIES, Wind, eastNorth, lonlat, windOut, type WindBody } from '../../planet-wind/flow.ts';
import { type Vector3, dot, mix, noise, unit } from '../kit.ts';
import { type Species } from '../../../../life/flora/growth/grow';
export class Breeze {
  w: Wind; d: Vector3; e: Vector3; n: Vector3; maps = new Map<number, Float32Array>();
  N: number; cell: number; dt = 1 / 12; at0: [number, number]; gain: number; t0: number;
  left = 0; mean: [number, number] = [0, 0];
  constructor(o: {
    body?: WindBody; seed?: number; lon?: number; lat?: number; centre?: [number, number];
    size?: number; cell?: number; mean?: number; start?: number; rough?: number;
  } = {}) {
    this.w = new Wind(o.body ?? BODIES.earth!, o.seed ?? 7, undefined, { height: () => 60, rough: () => o.rough ?? 0.5 });
    this.d = lonlat(o.lon ?? 12, o.lat ?? 48); [this.e, this.n] = eastNorth(this.d);
    this.cell = o.cell ?? 6; this.N = Math.ceil((o.size ?? 240) / this.cell) + 1;
    this.at0 = o.centre ?? [0, 0]; this.t0 = o.start ?? 5e4;
    const U = this.w.mean(this.d, this.t0).U10; this.gain = o.mean ? o.mean / Math.max(U, 0.3) : 1;
  }
  private map(k: number): Float32Array {
    let m = this.maps.get(k); if (m) return m;
    const { N } = this, o = windOut(), R = this.w.b.R; m = new Float32Array(2 * N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = this.at0[0] + (i - (N - 1) / 2) * this.cell, y = this.at0[1] + (j - (N - 1) / 2) * this.cell;
      const d = unit([0, 1, 2].map(a => this.d[a]! + (this.e[a]! * x + this.n[a]! * y) / R) as Vector3);
      this.w.at(d, 8, this.t0 + k * this.dt, this.cell, o);
      this.left = o.left * this.gain;
      this.mean = [dot(o.mean, this.e) * this.gain, dot(o.mean, this.n) * this.gain];
      m[2 * (j * N + i)] = dot(o.v, this.e) * this.gain;
      m[2 * (j * N + i) + 1] = dot(o.v, this.n) * this.gain;
    }
    if (this.maps.size > 400) this.maps.delete(this.maps.keys().next().value!);
    this.maps.set(k, m); return m;
  }
  at(x: number, y: number, t: number): [number, number] {
    const { N } = this;
    const u = Math.min(Math.max((x - this.at0[0]) / this.cell + (N - 1) / 2, 0), N - 1.001);
    const v = Math.min(Math.max((y - this.at0[1]) / this.cell + (N - 1) / 2, 0), N - 1.001);
    const i = u | 0, j = v | 0, p = u - i, q = v - j, s = t / this.dt, k = Math.floor(s), f = s - k;
    const r: [number, number] = [0, 0];
    for (const [kk, w] of [[k, 1 - f], [k + 1, f]] as const) {
      if (w < 1e-6) continue;
      const m = this.map(kk);
      for (let a = 0; a < 2; a++) {
        const r0 = m[2 * (j * N + i) + a]! * (1 - p) + m[2 * (j * N + i + 1) + a]! * p;
        const r1 = m[2 * ((j + 1) * N + i) + a]! * (1 - p) + m[2 * ((j + 1) * N + i + 1) + a]! * p;
        r[a]! += w * (r0 * (1 - q) + r1 * q);
      }
    }
    const U = Math.hypot(this.mean[0], this.mean[1]) + 1e-6, cx = this.mean[0] / U, cy = this.mean[1] / U;
    const al = (x * cx + y * cy) - U * t, ac = -x * cy + y * cx; let a = 0, c = 0;
    for (const [l, g] of [[15, 0.8], [6, 0.6], [2.6, 0.4]] as const) {
      a += g * noise(al / l, ac / (l * 0.45), t * 1.2 / l, 71);
      c += g * noise(al / l + 40, ac / (l * 0.45), t * 1.2 / l, 72);
    }
    r[0] += this.left * 2.6 * (a * cx - 0.6 * c * cy);
    r[1] += this.left * 2.6 * (a * cy + 0.6 * c * cx);
    return r;
  }
}
export type WindAt = (x: number, y: number, t: number) => [number, number];
// source: Moore and Maguire 2004 (conifers; prior coefficients)
export const swayHz = (D: number, H: number): number => 0.095 + 3.44 * (100 * D) / (H * H);
export const push = (v: [number, number]): [number, number] => {
  const s = Math.hypot(v[0], v[1]), k = s / (1 + s / 14);
  return [v[0] * k, v[1] * k];
};
export function answer(wind: WindAt, x: number, y: number, t: number, f: number, z: number, n = 26): [number, number] {
  const w = 2 * Math.PI * f, wd = w * Math.sqrt(1 - z * z), T = Math.min(3.2 / (z * w), 7 / f);
  const o: [number, number] = [0, 0]; let s = 0;
  for (let i = 0; i < n; i++) {
    const a = T * (i + 0.5) / n, h = Math.exp(-z * w * a) * Math.sin(wd * a), p = push(wind(x, y, t - a));
    s += h; o[0] += h * p[0]; o[1] += h * p[1];
  }
  const k = 1 / s; return [o[0] * k, o[1] * k];
}
export const lean = (wind: WindAt, x: number, y: number, t: number, h: number): [number, number] => {
  const a = push(wind(x, y, t - 0.12)), k = 0.0075 * Math.min(1.5, 0.6 + h), s = Math.hypot(a[0], a[1]) * k;
  const m = s > 0 ? 0.85 * Math.tanh(s) / s * k : 0, q = 0.05 * Math.min(1, s * 1.5);
  const ph = noise(x * 0.9, y * 0.9, 1.5, 4) * 9 + x * 1.3;
  return [a[0] * m + q * Math.sin(12.5 * t + ph), a[1] * m + q * Math.sin(10.7 * t + ph * 1.7)];
};
export const shear = (S: Species, D: number, H: number, wind: WindAt, x: number, y: number, t: number): [number, number] => {
  const a = answer(wind, x, y, t, swayHz(D, H), 0.09, 14); void S;
  return [a[0] * 0.0004, a[1] * 0.0004];
};
export { mix };
