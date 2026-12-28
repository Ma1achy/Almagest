// source: cloud/living-places adea8756b living-ground/bark.ts
import { type Vector3, mix, sat, smooth } from './kit';
import type { Skin } from './kit';
type Metres = number;
type UnitShare = number;
export interface BarkSpec {
  kind: 'ridge' | 'plate' | 'paper' | 'flake' | 'fibre' | 'peel' | 'ring' | 'hide' | 'rib';
  cell: Metres;
  depth: Metres;
  top: Vector3;
  low: Vector3;
  odd: Vector3;
  moss?: UnitShare;
  lichen?: UnitShare;
  rough?: number;
}
const h2 = (x: number, y: number, s: number) => {
  let h = (Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(s, 0x165667b1)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
const md = (a: number, n: number) => ((a % n) + n) % n;
function periodicNoise(x: number, y: number, nx: number, ny: number, s: number): number {
  x *= nx;
  y *= ny;
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
  const u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  const H = (a: number, b: number) => h2(md(a, nx), md(b, ny), s);
  return 2 * mix(mix(H(i, j), H(i + 1, j), u), mix(H(i, j + 1), H(i + 1, j + 1), u), v) - 1;
}
const per = periodicNoise;
const fb = (x: number, y: number, nx: number, ny: number, s: number, o = 4) => { let v = 0, a = 0.5; for (let i = 0; i < o; i++) { v += a * per(x, y, nx, ny, s + i); nx *= 2; ny *= 2; a *= 0.5; } return v; };
const C = { e: 0, id: 0, f: 0 };
function cell(x: number, y: number, nx: number, ny: number, s: number): void {
  x *= nx;
  y *= ny;
  const i = Math.floor(x), j = Math.floor(y);
  let a = 9, b = 9;
  for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) {
    const u = md(i + p, nx), v = md(j + q, ny);
    const dx = i + p + 0.12 + 0.76 * h2(u, v, s) - x;
    const dy = j + q + 0.12 + 0.76 * h2(u, v, s + 1) - y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < a) { b = a; a = d; C.id = h2(u, v, s + 2); } else if (d < b) b = d;
  }
  C.e = b - a;
  C.f = a;
}
export function relief(b: BarkSpec, u: number, v: number): { h: number; c: Vector3; w: number; odd: number } {
  u = md(u, 1); v = md(v, 1); let h = 0.5, w = 0, odd = 0, t = 1; const fine = fb(u, v, 24, 24, 90, 4);
  switch (b.kind) {
    case 'ridge': {
      const x = u + 0.030 * fb(u, v, 5, 9, 1) + 0.012 * fb(u, v, 18, 26, 5), y = v + 0.03 * fb(u, v, 6, 5, 9), a = per(x, y, 9, 2, 11) + 0.45 * per(x, y, 17, 5, 12), b2 = per(x + 0.31, y, 14, 3, 21) + 0.5 * per(x, y, 27, 9, 22), c2 = per(x, y + 0.2, 6, 11, 31) + 0.5 * per(x, y, 13, 23, 32), k1 = smooth(0.0, 0.42, Math.abs(a)), k2 = smooth(0.0, 0.30, Math.abs(b2)), k3 = smooth(0.0, 0.13, Math.abs(c2)); const cr = k1 * (0.5 + 0.5 * k2) * (0.80 + 0.20 * k3);
      h = 0.06 + 0.74 * cr + 0.28 * fine * (0.3 + cr) + 0.06 * per(x, y, 40, 14, 71); w = sat(1.15 * (1 - cr) - 0.12); t = 0.92 + 0.55 * fine + 0.18 * per(u, v, 6, 4, 77); odd = smooth(0.05, 0.4, fb(u, v, 5, 5, 40)) * smooth(0.5, 0.9, cr) * 0.7; break; }
    case 'plate': {
      const x = u + 0.035 * fb(u, v, 6, 7, 1) + 0.016 * fb(u, v, 22, 24, 5), y = v + 0.045 * fb(u, v, 6, 6, 9), a = per(x, y, 7, 3, 11) + 0.4 * per(x, y, 15, 7, 12), b2 = per(x, y + 0.4, 4, 6, 21) + 0.45 * per(x, y, 9, 13, 22), k1 = smooth(0.0, 0.26, Math.abs(a)), k2 = smooth(0.0, 0.16, Math.abs(b2)), cr = k1 * (0.42 + 0.58 * k2), q = (fb(x, y, 11, 7, 30, 4) * 1.6 + 0.6 * k1 * k2 + 0.6) * 4.2, l = Math.floor(q), z = q - l, lay = (l + smooth(0.0, 0.22, z)) / 6.5;
      h = 0.05 + 0.50 * cr + 0.40 * sat(lay) * cr + 0.10 * fine; w = sat(1.1 * (1 - cr) - 0.08); t = 0.80 + 0.42 * h2(l, 3, 7) + 0.45 * fine - 0.30 * smooth(0.12, 0.0, z); odd = sat(h2(l, 9, 8) * 1.25 - 0.25) * smooth(0.3, 0.8, cr); break; }
    case 'paper': { const y = v + 0.012 * fb(u, v, 3, 3, 3), row = Math.floor(y * 120), z = y * 120 - row, on = h2(md(row, 120), 1, 5), c0 = h2(md(row, 120), 2, 5), l = 0.012 + 0.07 * h2 (md(row, 120), 3, 5), d = Math.abs(md(u - c0 + 0.5, 1) - 0.5), len2 = on > 0.50 ? smooth(l, l * 0.6, d) * smooth(0.5, 0.2, Math.abs(z - 0.5)) : 0; cell(u + 0.05 * fb(u, v, 5, 5, 8), v + 0.03 * fb(u, v, 6, 6, 9), 3, 7, 21); const p = C.id > 0.72 ? smooth(0.12 + 0.75 * (C.id - 0.72), 0.0, C.f + 0.20 * fb(u, v, 14, 30, 70)) : 0, curl = smooth(0.25, 0.32, fb(u, v, 3, 9, 50)) * smooth(0.40, 0.33, fb(u, v, 3, 9, 50)); h = 0.6 - 0.18 * len2 - 0.4 * p * (0.6 + 0.8 * fine) + 0.25 * curl; w = Math.max(len2 * 0.85, p); t = 0.95 + 0.16 * fb(u, v, 2, 14, 60) + 0.08 * fine; odd = smooth(0.0, 0.5, fb(u, v, 2, 5, 33)) * 0.55 + curl * 0.6; break; }
    case 'flake': { const x = u + 0.03 * fb(u, v, 6, 6, 1); cell(x, v, 11, 9, 11); const e = C.e, id = C.id, cr = smooth(0.02, 0.28, e); h = 0.2 + 0.45 * cr * (0.5 + id * 0.7) + 0.25 * (0.5 - C.f) + 0.14 * fine; w = 0.8 * (1 - cr); t = 0.72 + 0.55 * id + 0.4 * fine; odd = smooth(0.6, 0.9, id); break; }
    case 'fibre': {
      const x = u + 0.035 * fb(u, v, 4, 3, 1) + 0.010 * fb(u, v, 14, 6, 3), a = per(x, v, 6, 1, 11) + 0.35 * per(x, v, 13, 2, 12), b2 = per(x + 0.4, v, 11, 2, 21) + 0.4 * per(x, v, 23, 3, 22), cr = smooth(0.0, 0.5, Math.abs(a)) * (0.6 + 0.4 * smooth(0, 0.3, Math.abs(b2))), f = fb(x, v, 48, 4, 60, 4), g = fb(x, v, 19, 2, 65, 3); h = 0.08 + 0.66 * cr + 0.20 * g * cr + 0.12 * f; w = 0.85 * (1 - cr); t = 0.95 + 0.5 * f + 0.3 * g; odd = smooth(0.15, 0.7, g + 0.4 * f); break; }
    case 'peel': { const a = fb(u + 0.1 * fb(u, v, 3, 2, 8), v, 4, 2, 11, 5), b2 = fb(u, v + 0.06 * a, 6, 3, 21, 5), s = smooth(0.02, 0.06, a), q = smooth(0.12, 0.17, b2); h = 0.4 + 0.18 * s + 0.2 * q + 0.06 * fine; odd = s * (1 - q) * 0.9; w = q * 0.75; t = 0.92 + 0.22 * fb(u, v, 9, 2, 44) + 0.10 * fine - 0.25 * smooth(0.03, 0.0, Math.abs(a - 0.04)); break; }
    case 'ring': { const n = 9, y = v * n + 0.25 * fb(u, v, 3, 3, 2), j = Math.floor(y), z = y - j, ck = smooth(0.62, 0.9, 1 - Math.abs(per(u + 0.02 * fb(u, v, 8, 8, 4), v, 30, 4, 12))); h = 0.35 + 0.45 * z ** 0.6 * smooth(1, 0.88, z) - 0.25 * ck + 0.16 * fine; w = Math.max(smooth(0.16, 0.0, z), ck * 0.7) * 0.9; t = 0.8 + 0.3 * h2(md(j, n), 0, 3) + 0.4 * fine; odd = smooth(0.2, 0.6, fb(u, v, 4, 6, 40)); break; }
    case 'hide': { const f = fb(u, v, 3, 9, 11, 5), g = fb(u, v, 5, 3, 21, 4); h = 0.5 + 0.35 * f + 0.25 * g + 0.10 * fine; w = 0.6 * smooth(-0.1, -0.45, f); t = 0.95 + 0.25 * g + 0.2 * fine; odd = smooth(0.12, 0.35, fb(u, v, 5, 5, 50, 5)); break; }
    case 'rib': { const d = Math.min(u, 1 - u), k = v * 3, z = Math.abs(k - Math.floor(k) - 0.5), a = Math.hypot(d * 2.2, z * 0.75); h = 0.5 + 0.03 * fine + 0.3 * smooth(0.12, 0.05, a); odd = smooth(0.13, 0.08, a); w = 0.7 * smooth(0.25, 0.5, d); t = 0.95 + 0.14 * fine; break; }
  }
  const c: Vector3 = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const base = mix(b.top[i]!, b.odd[i]!, sat(odd));
    const low = b.kind === 'paper' || b.kind === 'rib' ? b.low[i]! : mix(b.low[i]!, b.top[i]!, 0.30);
    c[i] = Math.max(0.004, mix(base, low, sat(w)) * Math.max(0.25, t));
  }
  return { h: sat(h), c, w: sat(w), odd: sat(odd) };
}
const made = new Map<string, Skin>();
export function skin(b: BarkSpec, n = 1024): Skin { const key = JSON.stringify([n, b.kind, b.top, b.low, b.odd]), old = made.get(key); if (old) return old; const s = bake(b, n); made.set(key, s); return s; }
function bake(b: BarkSpec, n: number): Skin { const d = new Uint8Array(4 * n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const r = relief(b, x / n, y / n), o = 4 * (y * n + x); for (let i = 0; i < 3; i++) d[o + i] = Math.round(255 * Math.sqrt(sat(r.c[i]!))); d[o + 3] = Math.round(255 * r.h); } return { w: n, h: n, d }; }
export const reader = (s: Skin) => (u: number, v: number): number => { const x = md(u, 1) * s.w, y = md(v, 1) * s.h, i = Math.floor(x), j = Math.floor(y), p = x - i, q = y - j, g = (a: number, b: number) => s.d[4 * (md(b, s.h) * s.w + md(a, s.w)) + 3]! / 255; return mix(mix(g(i, j), g(i + 1, j), p), mix(g(i, j + 1), g(i + 1, j + 1), p), q); };
