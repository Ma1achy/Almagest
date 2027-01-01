// source: cloud/living-places adea8756b living-places/land.ts
import * as det from '../../../../../core/math/det';
import { mix, noise, sat, smooth, type Vector3 } from '../../kit';
import type { Spot } from '../site';
import type { Cause } from './cause';
import type { Land } from './stand';
export const given = new Map<string, ArrayBuffer>();
type Metres = number;
type Degrees = number;
export class Solved {
  n: number; p: { half: number; h: Float32Array; a: Float32Array; w: Float32Array; ice: Float32Array }[] = [];
  constructor(name: string) { const raw = given.get(name)!, d = new DataView(raw), b = { buffer: raw, byteOffset: 0, readInt32LE: (o: number) => d.getInt32(o, true), readDoubleLE: (o: number) => d.getFloat64(o, true) }; this.n = b.readInt32LE(4); const m = b.readInt32LE(40), c = this.n * this.n; let o = 48; const take = () => { const v = new Float32Array(b.buffer.slice(b.byteOffset + o, b.byteOffset + o + 4 * c)); o += 4 * c; return v; }; for (let k = 0; k < m; k++) { const half = b.readDoubleLE(o); o += 8; this.p.push({ half, h: take(), a: take(), w: take(), ice: take() }); } }
  static has(name: string): boolean { return given.has(name); }
  private read(a: Float32Array, half: number, x: number, y: number): number { const n = this.n, c = n / (2 * half), u = Math.min(Math.max((x + half) * c - 0.5, 1), n - 3.001), v = Math.min(Math.max((y + half) * c - 0.5, 1), n - 3.001), i = u | 0, j = v | 0, f = u - i, g = v - j, w = (t: number): [number, number, number, number] => [det.whole((1 - t), 3) / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6, t * t * t / 6], X = w(f), Y = w(g); let s = 0; for (let q = 0; q < 4; q++) { const o = (j + q - 1) * n + i - 1; s += Y[q]! * (X[0] * a[o]! + X[1] * a[o + 1]! + X[2] * a[o + 2]! + X[3] * a[o + 3]!); } return s; }
  get(k: 'h' | 'a' | 'w' | 'ice', x: number, y: number): number { const m = Math.max(Math.abs(x), Math.abs(y)); let v = 0; for (let q = 0; q < this.p.length; q++) { const p = this.p[q]!, t = 1 - smooth(0.80, 0.97, m / p.half); if (q && t <= 0) break; if (t >= 1 && q + 1 < this.p.length && m < this.p[q + 1]!.half * 0.8) continue; v = q ? mix(v, this.read(p[k], p.half, x, y), t) : this.read(p[k], p.half, x, y); } return v; }
}
const kept = new Map<string, Solved>();
export const solved = (n: string): Solved => { let s = kept.get(n); if (!s) { s = new Solved(n); kept.set(n, s); } return s; };
export interface Ground {
  cause: Cause;
  seed: number;
  far?: [name: string, xM: Metres, yM: Metres];
  steep?: number;
  crags?: boolean;
  level?: Metres;
  swell?: Metres;
  hummock?: Metres;
  rough?: Metres;
  wide?: Metres;
  shape?: (x: Metres, y: Metres) => Metres;
  water?: Metres;
  bank?: (x: Metres, y: Metres) => Metres;
  change?: (x: Metres, y: Metres, p: Spot) => void;
  cover?: (x: Metres, y: Metres) => number;
  sunny?: Degrees;
}
export interface Country extends Land { high(x: number, y: number, fp: number): number; base: number; ice(x: number, y: number): number }
export function country(o: Ground): Country {
  const S = o.far && Solved.has(o.far[0]) ? solved(o.far[0]) : null, [ox, oy] = o.far ? [o.far[1], o.far[2]] : [0, 0], base = S ? S.get('h', ox, oy) : 0, c = o.cause, sd = o.seed, sw = o.swell ?? 0.8, W = o.wide ?? 60, hu = o.hummock ?? 0.05, ro = o.rough ?? 0.02;
  const crag = (x: number, y: number, fp: number): number => { const e = 24, H = (a: number, b: number) => S!.get('h', ox + a, oy + b), gx = (H(x + e, y) - H(x - e, y)) / (2 * e), gy = (H(x, y + e) - H(x, y - e)) / (2 * e), s = det.hypot(gx, gy), k = smooth(0.30, 0.75, s); if (k <= 0) return 0; const W3 = [0, 1, 2].map(q => { const a = q * Math.PI / 3, v = (gx * det.cos(a) + gy * det.sin(a)) / (s + 1e-6); return det.whole(Math.max(0, v * v - 0.25), 2); }), t3 = W3[0]! + W3[1]! + W3[2]! + 1e-9; let z = 0;
    for (const [l, a, long] of [[190, 0.080, 2.2], [83, 0.085, 1.7], [37, 0.062, 1.4], [15, 0.045, 1.1]] as const) { const w = smooth(0.8, 0.35, fp / l); if (!w) break; const here = smooth(-1.2, 0.8, noise(x / (l * 3.1), y / (l * 3.1), l, sd + 72)); if (here <= 0) continue; let n = 0; for (let q = 0; q < 3; q++) { const g = W3[q]! / t3; if (g < 0.02) continue; const r = q * Math.PI / 3, c = det.cos(r), d = det.sin(r), u = -x * d + y * c, v = x * c + y * d, m = noise(u / l + 0.6 * noise(v / l / 1.7, u / l / 2.5, q, sd + 71), v / (l * long), l + q, sd + 70); n += g * (m > 0 ? 0.55 - Math.min(1.1, m) : 0.55 - 0.45 * Math.abs(m)); }   z += w * l * a * here * n; } return k * z; };
  const far = (x: number, y: number, fp: number) => { if (!S) return 0; const r = det.hypot(x, y), k = o.level ? smooth(o.level, o.level * 4, r) : 1; if (k <= 0) return 0; const z = (S.get('h', ox + x, oy + y) - base + (o.crags === false ? 0 : crag(x, y, fp))) * (o.steep ?? 1) * k; return o.level ? Math.max(z, 0.02 * Math.min(z, 0)) + 1.5 * k : z; };
  const high = (x: number, y: number, fp: number): number => { let z = far(x, y, fp) + (o.shape ? o.shape(x, y) : 0); const a = (l: number) => smooth(0.7, 0.3, fp / l); if (sw) { const w = a(W * 0.4); if (w) z += 0.6 * sw * w * (noise(x / W, y / W, 0.5, sd) + 0.35 * noise(x / W * 2.7, y / W * 2.7, 1.5, sd + 1)); } if (hu) { const w = a(1.3); if (w) { const n = noise(x / 2.4, y / 2.4, 2.5, sd + 2), m = noise(x / 0.95, y / 0.95, 3.5, sd + 3); z += hu * w * (0.7 * n + 0.35 * Math.max(0, m)); } } if (ro) { const w = a(0.35); if (w) z += 0.6 * ro * w * (noise(x / 0.41, y / 0.41, 4, sd + 4) + 0.55 * noise(x / 0.17, y / 0.17, 5, sd + 5) * a(0.15) + 0.35 * noise(x / 0.062, y / 0.062, 6, sd + 6) * a(0.05)); } return z; };
  const sunA = (o.sunny ?? 270) * Math.PI / 180, L: Country = { cause: c, seed: sd, cover: 1, land: o.cover, water: o.water, bank: o.bank, high, base, ice: (x, y) => S ? S.get('ice', ox + x, oy + y) : 0, at(x, y): Spot {
    const r = det.hypot(x, y), fp = r < 400 ? 0.5 : 6, e = r < 400 ? 1.2 : 12, z = high(x, y, fp), gx = (high(x + e, y, fp) - high(x - e, y, fp)) / (2 * e), gy = (high(x, y + e, fp) - high(x, y - e, fp)) / (2 * e), sl = det.hypot(gx, gy), low = noise(x / W, y / W, 0.5, sd) + 0.35 * noise(x / W * 2.7, y / W * 2.7, 1.5, sd + 1);
    const sun = -(gx * det.cos(sunA) + gy * det.sin(sunA)) / Math.sqrt(1 + sl * sl), p: Spot = { z, gx, gy, T: c.T - 0.0065 * (z > 60 || z < -60 ? z : 0) + 1.6 * sun, wet: sat(c.wet - 0.10 * low * (sw ? 1 : 0) - 0.14 * sun - 0.10 * smooth(0.3, 0.9, sl) + 0.05 * noise(x / 9, y / 9, 6, sd)), soil: sat((c.soil + 0.22 * noise(x / 13, y / 13, 8, sd) + 0.12 * noise(x / 3.7, y / 3.7, 9, sd)) * smooth(1.35, 0.55, sl)) };
    if (S) { const w = S.get('w', ox + x, oy + y); if (w > 0.03) p.wet = Math.max(p.wet, sat(0.6 + w)); }
    if (o.water !== undefined) p.wet = Math.max(p.wet, 1 - 0.42 * sat((z - o.water) / 0.9)); if (o.bank) { const b = o.bank(x, y); if (b < 14) p.wet = Math.max(p.wet, 1 - 0.40 * sat(b / 14)); } o.change?.(x, y, p); return p; } }; return L;
}
// source: ESTIMATE, bare soil reflectance within measured 0.05–0.35
export function earth(c: Cause): Vector3 { const humus = smooth(20, 4, c.T) * smooth(0.25, 0.6, c.wet), red = smooth(15, 25, c.T) * smooth(0.10, 0.3, c.wet), dry = smooth(0.28, 0.08, c.wet), a: Vector3 = [0.115, 0.083, 0.056], b: Vector3 = [0.055, 0.042, 0.032], r: Vector3 = [0.17, 0.082, 0.042], d: Vector3 = [0.27, 0.205, 0.145]; return [0, 1, 2].map(i => { let v = mix(a[i]!, b[i]!, humus); v = mix(v, r[i]!, red * 0.85); return mix(v, d[i]!, dry); }) as Vector3; }
export function rockTone(x: number, y: number, z: number, fp: number, c: Vector3 = [0.185, 0.172, 0.152]): Vector3 { const w = (l: number) => smooth(0.6, 0.2, fp / l), u = z + 0.22 * x + 0.10 * y + 1.2 * noise(x / 40, y / 40, 1, 61), bed = noise(u / 5.5, x / 220, y / 220, 62) * w(5) + 0.6 * noise(u / 1.3, x / 60, y / 60, 63) * w(1.2), g = 0.5 * noise(x / 26, y / 26, z / 26, 64) + 0.35 * noise(x / 6, y / 6, z / 6, 65) * w(6) + 0.28 * noise(x / 1.4, y / 1.4, z / 1.4, 66) * w(1.4) + 0.22 * noise(x / 0.3, y / 0.3, z / 0.3, 67) * w(0.3) + 0.18 * noise(x / 0.07, y / 0.07, z / 0.07, 68) * w(0.07), J = (a: number, l: number, s: number) => { const p = x * det.cos(a) + y * det.sin(a), q = y * det.cos(a) - x * det.sin(a), v = Math.abs(noise(p / l, q / (l * 5), z / (l * 3.4), s) + 0.35 * noise(p / l * 3, q / l, z / l, s + 1)), open = smooth(-0.1, 0.9, noise(x / l / 2, y / l / 2, z / l / 2, s + 2)); return smooth(0.13 + 0.5 * fp / l, 0.02, v) * open * w(l * 0.6); }  , crack = Math.max(J(0.4, 2.3, 69), 0.8 * J(1.9, 1.5, 71)), li = smooth(0.35, 0.9, noise(x / 0.9, y / 0.9, z / 0.9, 73) + 0.5 * noise(x / 0.2, y / 0.2, z / 0.2, 74)) * w(0.9), k = det.exp(0.17 * bed + 0.24 * g) * (1 - 0.6 * crack), rust = 0.5 + 0.5 * det.tanh(0.8 * noise(x / 17, y / 17, z / 9, 75) + 0.4 * bed); return [0, 1, 2].map(i => { const v = c[i]! * k * [1 + 0.10 * rust, 1, 1 - 0.10 * rust][i]!; return v + li * 0.5 * ([0.27, 0.275, 0.215][i]! - v); }) as Vector3; }
