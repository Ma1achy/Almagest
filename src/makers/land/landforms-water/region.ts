import { Rand } from '../planet-surfaces/core.ts';

export const COVERS = ['soil', 'mud', 'silt', 'sand', 'ice', 'gravel', 'debris', 'travertine', 'grass', 'reed', 'forest', 'snow', 'frost', 'dark', 'foam'] as const;
export type Cover = typeof COVERS[number];
export interface Volume { x0: number; y0: number; z0: number; nx: number; ny: number; nz: number; s: number; d: Float32Array } // signed distance, m, positive inside rock
export interface Bed { top: number; hard: number; rgb: [number, number, number] }
export interface Region {
  name: string; n: number; dx: number; g: number; R: number; seed: number;
  rock: Float32Array; soil: Float32Array; ice: Float32Array; // m: rock surface height, loose cover, ice
  water: Float32Array;
  A: Float32Array; vx: Float32Array; vy: Float32Array; silt: Float32Array; // m2 upstream; m/s; suspended load 0..1
  cover: Partial<Record<Cover, Float32Array>>; // 0..1
  beds?: Bed[]; dip?: [number, number]; bedPeriod?: number;
  vol?: Volume; seconds: Record<string, number>;
  mist?: [number, number, number, number, number][];
  outside: 'mirror' | 'edge';
  band?: { low?: [number, number]; high?: [number, number] };
}
export const DRY = -1e6;
export const plane = (n: number, v = 0) => { const a = new Float32Array(n * n); if (v) a.fill(v); return a; };
export function region(name: string, n: number, dx: number, seed: number, g = 9.81, R = 6.371e6): Region {
  return { name, n, dx, g, R, seed, rock: plane(n), soil: plane(n), ice: plane(n), water: plane(n, DRY), A: plane(n), vx: plane(n), vy: plane(n), silt: plane(n), cover: {}, seconds: {}, outside: 'mirror' };
}
export const cover = (r: Region, c: Cover) => (r.cover[c] ??= plane(r.n));
export const top = (r: Region, i: number) => r.rock[i]! + r.soil[i]! + r.ice[i]!;
export const timed = <T>(_r: Region, _what: string, f: () => T): T => f();

export function spread(r: Region, cells = 4): void {
  const { n, water: w } = r; let edge: number[] = [];
  for (let i = 0; i < n * n; i++) if (w[i]! > DRY / 2) edge.push(i);
  const seen = new Uint8Array(n * n); for (const i of edge) seen[i] = 1;
  for (let q = 0; q < cells; q++) {
    const next: number[] = [], sum = new Map<number, [number, number]>();
    for (const i of edge) { const x = i % n, y = (i / n) | 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= n || Y >= n) continue; const k = Y * n + X; if (seen[k]) continue; const s = sum.get(k); if (s) { s[0] += w[i]!; s[1]++; } else sum.set(k, [w[i]!, 1]); } }
    for (const [k, [a, b]] of sum) { w[k] = a / b; seen[k] = 1; next.push(k); } edge = next;
  }
}
export function blur(a: Float32Array, n: number, radius: number, times = 2): Float32Array {
  const t = new Float32Array(n * n), R = Math.max(1, Math.round(radius)), m = 1 / (2 * R + 1);
  for (let q = 0; q < times; q++) for (let ax = 0; ax < 2; ax++) {
    const st = ax ? n : 1, so = ax ? 1 : n; t.set(a);
    for (let o = 0; o < n; o++) { const b = o * so; let s = 0; for (let k = -R; k <= R; k++) s += t[b + Math.min(n - 1, Math.max(0, k)) * st]!; for (let i = 0; i < n; i++) { a[b + i * st] = s * m; s += t[b + Math.min(n - 1, i + R + 1) * st]! - t[b + Math.max(0, i - R) * st]!; } }
  }
  return a;
}
/** Distance in metres to the nearest marked cell (two sweeps, error under 4 %), and that cell's index. */
export function distance(mark: (i: number) => boolean, n: number, dx: number, near?: Int32Array): Float32Array {
  const d = new Float32Array(n * n).fill(1e9), id = near ?? new Int32Array(n * n);
  for (let i = 0; i < n * n; i++) if (mark(i)) { d[i] = 0; id[i] = i; }
  const go = (y0: number, y1: number, s: number) => { for (let y = y0; y !== y1; y += s) for (let ps = 0; ps < 2; ps++) for (let q = 0; q < n; q++) { const x = ps ? n - 1 - q : q, i = y * n + x; let b = d[i]!, bi = id[i]!; const t = (X: number, Y: number) => { if (X < 0 || Y < 0 || X >= n || Y >= n) return; const k = Y * n + X; if (d[k]! > 1e8) return; const j = id[k]!, e = Math.hypot(j % n - x, ((j / n) | 0) - y); if (e < b) { b = e; bi = j; } }; t(x - 1, y); t(x + 1, y); t(x - 1, y - s); t(x, y - s); t(x + 1, y - s); d[i] = b; id[i] = bi; } };
  go(0, n, 1); go(n - 1, -1, -1); for (let i = 0; i < n * n; i++) d[i]! < 1e8 && (d[i]! *= dx); return d;
}
const GX = new Float64Array(64), GY = new Float64Array(64); for (let i = 0; i < 64; i++) { GX[i] = Math.cos(i * 0.0981747704) * 3.05; GY[i] = Math.sin(i * 0.0981747704) * 3.05; }
export function hash2D(x: number, y: number, s: number): number { let h = (Math.imul(x, 0x8da6b343) + Math.imul(y, 0xd8163841) + Math.imul(s, 0x165667b1)) | 0; h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return (h ^ (h >>> 15)) >>> 0; }
export function noise2D(x: number, y: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10);
  const p = hash2D(i, j, s) & 63, q = hash2D(i + 1, j, s) & 63, r = hash2D(i, j + 1, s) & 63, t = hash2D(i + 1, j + 1, s) & 63;
  const e = GX[p]! * a + GY[p]! * b, f = GX[q]! * (a - 1) + GY[q]! * b, g = GX[r]! * a + GY[r]! * (b - 1), h = GX[t]! * (a - 1) + GY[t]! * (b - 1);
  return (e + (f - e) * u) * (1 - v) + (g + (h - g) * u) * v;
}
export function fractalNoise2D(x: number, y: number, l: number, a: number, H: number, l1: number, s: number): number { let v = 0; for (let q = 2 ** -H, k = 0; l >= l1 && k < 16; l /= 2, a *= q, k++) v += a * noise2D(x / l + 17.3 * k, y / l + 9.1 * k, s + k * 131); return v; }
export const smooth = (a: number, b: number, x: number) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
export const clamp = (x: number, a: number, b: number) => x < a ? a : x > b ? b : x;
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export { Rand };
