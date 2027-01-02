// source: cloud/settlements d2f53bc62 settlements/boats.ts
import { lotRoll as rnd } from '../../settlements/town/variation';
import { Mesh, type Scene, type Vector3, spin } from '../ground/kit.ts';
import { type Mats, Pen } from './pen.ts';
const lib = new WeakMap<Scene, Map<string, number>>();
function hull(
  P: Pen, L: number, B: number, D: number, draft: number, c: Vector3,
  low: Vector3, full: number, sheer: number, deck: Vector3,
): void {
  const n = 16, k = 7;
  const pt = (i: number, j: number, s: number): Vector3 => {
    const t = i / n * 2 - 1;
    const a = t > 0 ? 1 - Math.abs(t) ** (2.2 + 2.5 * full) : 1 - 0.32 * Math.abs(t) ** (3 + 2 * full);
    const q = j / k;
    const z = -draft + (draft + D + sheer * (0.35 * t + 0.65) * t * t * (t > 0 ? 1.6 : 0.8)) * q;
    const w = B / 2 * a * Math.min(1, (0.12 + 0.88 * full) + (1 - full) * 0.9 * q ** 0.7)
      * (q < 0.25 ? 0.45 + 0.55 * Math.sqrt(q / 0.25) : 1);
    return [L / 2 * t * (0.93 + 0.07 * q), s * w, z];
  };
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
    const f: Vector3[] = [pt(i, j, s), pt(i + 1, j, s), pt(i + 1, j + 1, s), pt(i, j + 1, s)];
    const z = (f[0]![2] + f[2]![2]) / 2;
    P.face(s < 0 ? f : f.reverse(), z < 0.15 * draft ? low : c, P.m.plain);
  }
  for (let i = 0; i < n; i++) {
    const a = pt(i, k, -1), b = pt(i + 1, k, -1), d = -0.10 * (L < 15 ? 3.2 : 4);
    P.face([[a[0], a[1], a[2] + d], [b[0], b[1], b[2] + d], [b[0], -b[1], b[2] + d], [a[0], -a[1], a[2] + d]], deck, P.m.plain);
    P.face([[b[0], b[1], b[2] + d], [a[0], a[1], a[2] + d], a, b], deck, P.m.plain);
    P.face([[a[0], -a[1], a[2] + d], [b[0], -b[1], b[2] + d], [b[0], -b[1], b[2]], [a[0], -a[1], a[2]]], deck, P.m.plain);
  }
  const t = [0, 1, 2, 3, 4, 5, 6].map(j => [pt(0, j, -1), pt(0, j + 1, -1)] as const);
  for (const [a, b] of t) P.face([[a[0], -a[1], a[2]], a, b, [b[0], -b[1], b[2]]], c, P.m.plain);
}
const pole = (P: Pen, x: number, y: number, z0: number, z1: number, r: number, c: Vector3): void =>
  P.box(x - r, x + r, y - r, y + r, z0, z1, c);
function sail(
  P: Pen, x: number, z0: number, z1: number, w0: number, w1: number, turn: number, c: Vector3, belly = 0.14,
): void {
  const n = 6, C = Math.cos(turn), S = Math.sin(turn);
  const at = (i: number, j: number): Vector3 => {
    const t = j / n, u = (i / n - 0.5) * (w0 + (w1 - w0) * t);
    const b = belly * w0 * (1 - (2 * i / n - 1) ** 2) * Math.sin(Math.PI * (0.15 + 0.7 * t));
    return [x + S * u + C * b, C * u - S * b, z0 + (z1 - z0) * t];
  };
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const f = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
    P.face(f, c, P.m.plain);
    P.face(f.slice().reverse().map(p => [p[0] - 0.02, p[1], p[2]] as Vector3), c, P.m.plain);
  }
}
export function boat(
  sc: Scene, m: Mats, at: Vector3, turn: number, size: number,
  year: number, state: 'moored' | 'anchor' | 'way', id: number, d: number,
): void {
  const L = Math.max(4, Math.round(size)), v = id % 5, key = `${L}/${year}/${state}/${v}`;
  let l = lib.get(sc); if (!l) { l = new Map(); lib.set(sc, l); }
  let o = l.get(key);
  if (o === undefined) {
    const M = new Mesh(), P = new Pen(M, m, [0, 0, 0], [1, 0]);
    const u = (k: number) => rnd(v * 7 + L, k);
    const wood: Vector3 = [0.13 + 0.06 * u(1), 0.095 + 0.04 * u(1), 0.06];
    const tar: Vector3 = [0.045, 0.04, 0.035];
    const paint: Vector3 = [[0.05, 0.13, 0.22], [0.36, 0.06, 0.04], [0.06, 0.18, 0.12], [0.55, 0.53, 0.47], [0.07, 0.07, 0.075]][v]! as Vector3;
    const go = state === 'way';
    if (year > 1950 && L > 60) {
      const B = L * 0.145, D = L * 0.055 + 2, dr = L * 0.03;
      hull(P, L, B, D, dr, paint, [0.25, 0.05, 0.035], 0.92, L * 0.02, [0.22, 0.10, 0.07]);
      const X = -L * 0.36;
      P.box(X, X + L * 0.05 + 6, -B * 0.42, B * 0.42, D, D + 10 + L * 0.055, [0.62, 0.62, 0.60], m.plain);
      P.box(X - 1, X + L * 0.05 + 7, -B * 0.5, B * 0.5, D + 7 + L * 0.055, D + 9.6 + L * 0.055, [0.05, 0.06, 0.07], m.glass);
      P.box(X - 9, X - 2, -4, 4, D, D + 14 + L * 0.05, [0.3, 0.08, 0.05], m.plain);
      const INK: Vector3[] = [[0.30, 0.05, 0.03], [0.04, 0.10, 0.24], [0.05, 0.16, 0.10], [0.36, 0.17, 0.03], [0.42, 0.41, 0.38], [0.18, 0.05, 0.05]];
      for (let x = -L * 0.28; x < L * 0.38; x += 12.7) for (let y = -B * 0.45; y < B * 0.42; y += 2.5) for (let k = 0; k < 6; k++) {
        if (rnd(Math.round(x * 3 + y * 11), k) < 0.10 + 0.10 * k || Math.abs(y) > B * 0.48 * (1 - Math.max(0, x / L - 0.24) * 5)) break;
        P.box(x, x + 12.2, y, y + 2.4, D + k * 2.6 - 0.8, D + k * 2.6 + 1.75, INK[Math.floor(6 * rnd(Math.round(x * 7 + y * 3 + k * 19), 2))]!, m.plain);
      }
    } else if (year > 1950) {
      hull(P, L, L * 0.33, L * 0.13, L * 0.09, paint, [0.30, 0.06, 0.04], 0.55, L * 0.06, [0.33, 0.26, 0.17]);
      P.box(-L * 0.18, L * 0.06, -L * 0.10, L * 0.10, L * 0.05, L * 0.30, [0.62, 0.61, 0.57], m.plain);
      P.box(-L * 0.17, L * 0.062, -L * 0.101, L * 0.101, L * 0.19, L * 0.26, [0.04, 0.05, 0.055], m.glass);
      pole(P, -L * 0.22, 0, 0.1 * L, L * 0.62, 0.05, [0.4, 0.4, 0.4]);
    } else if (year > 1830 && L > 45) {
      hull(P, L, L * 0.15, L * 0.06, L * 0.04, tar, [0.22, 0.05, 0.035], 0.75, L * 0.03, wood);
      P.box(-L * 0.08, L * 0.12, -L * 0.05, L * 0.05, L * 0.05, L * 0.09, [0.5, 0.48, 0.42], m.plain);
      for (let i = 0; i < 12; i++) {
        const a = 0.5236 * i, b = 0.5236 * (i + 1), r = L * 0.022;
        P.face([
          [r * Math.cos(a), r * Math.sin(a), L * 0.08], [r * Math.cos(b), r * Math.sin(b), L * 0.08],
          [r * Math.cos(b), r * Math.sin(b), L * 0.22], [r * Math.cos(a), r * Math.sin(a), L * 0.22],
        ], [0.08, 0.065, 0.055], m.plain);
      }
      for (const x of [-0.3, 0.3]) pole(P, x * L, 0, 0, L * 0.38, 0.22, wood);
    } else {
      const B = L * (L > 12 ? 0.27 : 0.33), D = L * 0.085 + 0.25;
      hull(P, L, B, D, L * 0.055 + 0.15, L < 12 && year > 1700 ? paint : wood, tar, 0.45, L * 0.05, [0.24, 0.18, 0.11]);
      if (L < 12) for (const x of [-0.25, 0, 0.22]) P.box(x * L, x * L + 0.25, -B * 0.42, B * 0.42, D - 0.45, D - 0.38, [0.26, 0.2, 0.13], m.plain);
      const canvas: Vector3 = u(2) < 0.5 ? [0.52, 0.46, 0.36] : [0.28, 0.12, 0.07];
      const masts = L > 22 && year > 1500 ? 3 : 1;
      for (let k = 0; k < masts; k++) {
        const x = masts > 1 ? L * (0.28 - 0.29 * k) : L * 0.08;
        const h = L * (masts > 1 ? 0.95 - 0.12 * Math.abs(k - 1) : 0.92);
        pole(P, x, 0, 0, h, 0.012 * L * 0.6 + 0.03, wood);
        if (masts > 1) for (let y = 0; y < 3; y++) {
          const z = h * (0.28 + 0.24 * y), w = L * (0.5 - 0.1 * y) * 0.95;
          P.box(x - 0.1, x + 0.1, -w / 2, w / 2, z + h * 0.19, z + h * 0.205, wood);
          if (go) sail(P, x + 0.2, z, z + h * 0.19, w, w * 0.85, 0.25, canvas);
          else P.box(x - 0.22, x + 0.22, -w * 0.46, w * 0.46, z + h * 0.205, z + h * 0.225, canvas);
        } else if (go) sail(P, x + 0.1, h * 0.22, h * 0.9, L * 0.62, L * (year < 1500 ? 0.58 : 0.3), year < 1500 ? 0.3 : 1.2, canvas);
        else P.box(-L * 0.3, x, -0.11, 0.11, h * 0.24, h * 0.24 + 0.24, canvas);
      }
      if (L > 12) pole(P, L * 0.5, 0, D, D + 0.3, 0.1, wood);
    }
    o = sc.single(M); l.set(key, o);
  }
  const s = spin(turn), heel = state === 'way' && size < 60 && year < 1950 ? 0.10 : 0;
  void d;
  sc.put(o, [s[0]!, s[1]!, heel * s[1]!, at[0], s[4]!, s[5]!, heel * s[5]!, at[1], 0, 0, 1, at[2]]);
}
