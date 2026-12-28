import { broken } from '../../../../core/result';
// source: cloud/studio-worlds 4547f3268 studio-worlds/fields.ts
import { hash4, mix, noise, sat, smooth } from '../living-ground/kit.ts';
import { ridges, rolls } from '../planetary-habitats/land.ts';
export interface Field { f: string; w?: number; az?: number; at?: [number, number]; seed?: number; rough?: number; sharp?: number; wob?: number; wobw?: number; soft?: number; long?: number; out?: string; keep?: number; lee?: number; r?: number; rim?: number; n?: number; lo?: number; hi?: number; pow?: number }
const D = Math.PI / 180, U = (h: number, s: number) => (h >>> s & 1023) / 1023;
export function cells(x: number, y: number, seed: number, keep = 0.8): { edge: number; d: number; id: number; dx: number; dy: number } { const i = Math.floor(x), j = Math.floor(y); let a = 9, b = 9, id = 0, ax = 0, ay = 0, bx = 0, by = 0; for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) { const h = hash4(i + p, j + q, 11, seed), u = i + p + 0.5 + keep * (U(h, 0) - 0.5) - x, v = j + q + 0.5 + keep * (U(h, 10) - 0.5) - y, d = u * u + v * v; if (d < a) { b = a; bx = ax; by = ay; a = d; ax = u; ay = v; id = h; } else if (d < b) { b = d; bx = u; by = v; } } const l = Math.hypot(bx - ax, by - ay) || 1; return { edge: ((bx + ax) * (bx - ax) + (by + ay) * (by - ay)) / 2 / l, d: Math.sqrt(a), id, dx: ax, dy: ay }; }
const RAW: Record<string, (q: Field, u: number, v: number, fp: number, s: number, x: number, y: number) => number> = {
  const: () => 1,
  rolls: (q, u, v, fp, s) => rolls(u / (q.long ?? 1), v, q.w!, fp, s, q.rough ?? 0.5),
  ridges: (q, u, v, fp, s) => ridges(u / (q.long ?? 1), v, q.w!, fp, s, q.sharp ?? 1),
  patch: (q, u, v, _f, s) => noise(u / q.w! / (q.long ?? 1), v / q.w!, 1.7, s),
  dunes: (q, u, v, _f, s) => { const w = q.w!, k = u / w + (q.wob ?? 0.6) * noise(v / (q.wobw ?? 3 * w), u / (5 * w), 2, s) + 0.18 * noise(v / (0.6 * w), u / (2 * w), 5, s), c = k - Math.floor(k), l = q.lee ?? 0.76, h = c < l ? c / l : (1 - c) / (1 - l), a = 0.55 + 0.45 * noise(v / (2.4 * w), Math.floor(k) * 7.1, 3, s) * 1.4; return (c < l ? h * h * (3 - 2 * h) * 0.45 + 0.55 * h ** 1.5 : h) * Math.max(0.15, a); },
  waves: (q, u, v, _f, s) => 0.5 + 0.5 * Math.cos(2 * Math.PI * (u / q.w! + (q.wob ?? 0) * noise(v / (q.wobw ?? 4 * q.w!), u / (6 * q.w!), 1, s))),
    line: (q, u, v, _f, s) => { const d = v - (q.wob ?? 0) * (noise(u / (q.wobw ?? 1000), 0.3, 1, s) + 0.35 * noise(u / (q.wobw ?? 1000) * 2.7, 0.3, 4, s)); return Math.exp(-((d / q.w!) ** 2)); },
    off: (q, u, v, _f, s) => Math.abs(v - (q.wob ?? 0) * (noise(u / (q.wobw ?? 1000), 0.3, 1, s) + 0.35 * noise(u / (q.wobw ?? 1000) * 2.7, 0.3, 4, s))) / q.w!,
    step: (q, u, v, _f, s) => smooth(-q.w! / 2, q.w! / 2, u + (q.wob ?? 0) * (noise(v / (q.wobw ?? 1000), 0.7, 1, s) + 0.4 * noise(v / (q.wobw ?? 1000) * 2.9, 0.7, 4, s))),
    tilt: (q, u) => u / q.w!,
    away: (q, u, v) => Math.hypot(u / (q.long ?? 1), v) / q.w!,
    heap: (q, u, v, _f, s) => { const r = Math.hypot(u / (q.long ?? 1), v) / q.w! * (1 + (q.wob ?? 0) * noise(u / q.w! * 1.3, v / q.w! * 1.3, 2, s)); return r < 1 ? (1 - r * r) ** (q.sharp ?? 1.5) : 0; },
    cone: (q, u, v, fp, s) => { const r = Math.hypot(u, v) / q.w!, a = Math.atan2(v, u), k = 1 - r; if (k <= 0) return 0; const g = Math.abs(noise(Math.cos(a) * 5, Math.sin(a) * 5, r * 1.5, s)) + 0.5 * Math.abs(noise(Math.cos(a) * 12, Math.sin(a) * 12, r * 3, s + 1)) + 0.25 * Math.abs(noise(Math.cos(a) * 29, Math.sin(a) * 29, r * 6, s + 2)); void fp; return k ** (q.sharp ?? 1.7) * (1 + 0.10 * noise(u / q.w! * 3, v / q.w! * 3, 1, s)) - (q.wob ?? 0.05) * g * k * r * 4 * (1 - 0.5 * r); },
    bowl: (q, u, v, _f, s) => { const r = Math.hypot(u, v) / q.w! * (1 + (q.wob ?? 0.05) * noise(u / q.w!, v / q.w!, 2, s)), rim = q.rim ?? 0.25; return r < 1 ? r * r * (1 + rim) - 1 : rim * r ** -3.2; },
  plates: (q, u, v, _f, s) => { const w = q.w!, b = q.wob ?? 0, c = cells(u / (q.long ?? 1) / w + b * noise(u / w * 0.8, v / w * 0.8, 3, s), v / w + b * noise(u / w * 0.8, v / w * 0.8, 7, s), s, q.keep ?? 0.8); switch (q.out) { case 'id': return 2 * U(c.id, 5) - 1; case 'dome': return sat(1 - c.d * 1.35); case 'tilt': { const a = U(c.id, 3) * 6.2832; return c.dx * Math.cos(a) + c.dy * Math.sin(a); } default: return c.edge; } },
  cracks: (q, u, v, fp, s) => { const w = q.w!, b = q.wob ?? 0.12, c = cells(u / w + b * noise(u / w, v / w, 3, s), v / w + b * noise(u / w, v / w, 7, s), s, q.keep ?? 0.8), d = c.edge * w, t = (q.soft ?? 0.03 * w) + fp * 0.5; return smooth(t, 0, d) * Math.min(1, (q.soft ?? 0.03 * w) / Math.max(1e-6, fp * 0.4)); },
  rills: (q, u, v, _f, s) => { const w = q.w!, n = noise(v / w + 1.4 * noise(u / (6 * w), v / (3 * w), 1, s), u / (q.long ?? 12) / w, 4, s); return 1 - smooth(0, q.soft ?? 0.14, Math.abs(n)); },
  rings: (q, u, v, _f, s) => { const r = Math.hypot(u, v) / q.w! + (q.wob ?? 0) * noise(u / q.w! / 4, v / q.w! / 4, 1, s); return 0.5 + 0.5 * Math.cos(6.2832 * r); },
  swirl: (q, u, v, _f, s) => { const S = q.long ?? 6 * q.w!, c = cells(u / S, v / S, s, q.keep ?? 0.9), a = Math.atan2(c.dy, c.dx), k = (c.id & 3) === 0 ? 0 : c.id & 4 ? 1 : -1; return 0.5 + 0.5 * Math.cos(k * a - 6.2832 * (c.d * S / q.w! + (q.wob ?? 0.1) * noise(u / q.w! / 2, v / q.w! / 2, 1, s))); },
    spiral: (q, u, v) => { const r = Math.hypot(u, v), a = Math.atan2(v, u); return 0.5 + 0.5 * Math.cos((q.n ?? 1) * a - 6.2832 * r / q.w!); } };
export function field(q: Field, x: number, y: number, fp: number, seed: number): number { const g = RAW[q.f]; if (!g) broken('no field ' + q.f); const X = x - (q.at?.[0] ?? 0), Y = y - (q.at?.[1] ?? 0), c = Math.cos((q.az ?? 0) * D), s = Math.sin((q.az ?? 0) * D); let r = g(q, X * c + Y * s, Y * c - X * s, fp, seed + (q.seed ?? 0), x, y); if (q.lo !== undefined) { const t = Math.min(1, Math.max(0, (r - q.lo) / (q.hi! - q.lo))); r = t * t * (3 - 2 * t); } return q.pow ? Math.max(0, r) ** q.pow : r; }
export const FIELDS = Object.keys(RAW);
export { mix, sat, smooth };
