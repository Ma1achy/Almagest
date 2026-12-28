// source: cloud/settlements d2f53bc62 settlements/mass.ts
import { Mesh, type Scene, type Vector3, noise } from '../living-ground/kit.ts';
import type { Point2 } from '../../../life/alien/town-plans/plot.ts';
import { smooth } from './land/index.ts';
const G: Vector3 = [0.5, 0.5, 0.5];
export interface Mats { plain: number; rough: number; glass: number; metal: number }
export const mats = (sc: Scene): Mats => ({
  plain: sc.material('built plain', () => ({ kind: 4, refl: G, rough: 0.85, spot: 0.16 })),
  rough: sc.material('built rough', () => ({ kind: 4, refl: G, rough: 0.95, spot: 0.6 })),
  glass: sc.material('built glass', () => ({ kind: 4, refl: G, rough: 0.12, f0: 0.07 })),
  metal: sc.material('built metal', () => ({ kind: 4, refl: G, rough: 0.35, f0: 0.3 })),
});
export const rnd = (id: number, k: number): number => {
  const s = Math.sin(id * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s);
};
const two = (c: Vector3, k = 1): Vector3 => [c[0] * 2 * k, c[1] * 2 * k, c[2] * 2 * k];
export type WallHole = { x0: number; x1: number; z0: number; z1: number; door?: boolean; frame?: Vector3 };
export class Pen {
  M: Mesh; m: Mats; o: Vector3; u: Point2; n: Point2;
  constructor(M: Mesh, m: Mats, o: Vector3, u: Point2) { this.M = M; this.m = m; this.o = o; this.u = u; this.n = [-u[1], u[0]]; }
  w(p: Vector3): Vector3 {
    return [this.o[0] + this.u[0] * p[0] + this.n[0] * p[1], this.o[1] + this.u[1] * p[0] + this.n[1] * p[1], this.o[2] + p[2]];
  }
  face(p: Vector3[], c: Vector3, mat: number, tone?: (p: Vector3) => number): void {
    const q = p.map(v => this.w(v)), a = q[0]!, b = q[1]!, d = q[q.length - 1]!;
    const x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], y = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n: Vector3 = [x[1]! * y[2]! - x[2]! * y[1]!, x[2]! * y[0]! - x[0]! * y[2]!, x[0]! * y[1]! - x[1]! * y[0]!];
    const l = Math.hypot(...n); if (l < 1e-9) return;
    const N: Vector3 = [n[0] / l, n[1] / l, n[2] / l];
    const i = q.map((v, k) => this.M.vert(v, N, 0, 0, two(c, tone ? tone(p[k]!) : 1)));
    for (let k = 1; k + 1 < i.length; k++) this.M.tri(i[0]!, i[k]!, i[k + 1]!, mat);
  }
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: Vector3, mat = this.m.plain, top = c): void {
    this.face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], c, mat);
    this.face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], c, mat);
    this.face([[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]], c, mat);
    this.face([[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]], c, mat);
    this.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], top, mat);
  }
  stone(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: Vector3, seed: number, wet = -1e9): void {
    this.box(x0 + 0.02, x1 - 0.02, y0 + 0.02, y1 - 0.02, z0, z1 - 0.01, [c[0] * 0.45, c[1] * 0.45, c[2] * 0.42]);
    const C: Point2[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], h = 0.42, n = Math.max(1, Math.round((z1 - z0) / h));
    for (let s = 0; s < 4; s++) {
      const a = C[s]!, b = C[(s + 1) % 4]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), d: Point2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      for (let k = 0; k < n; k++) {
        const za = z0 + (z1 - z0) * k / n + 0.012, zb = z0 + (z1 - z0) * (k + 1) / n - 0.012; let x = 0, i = 0;
        while (x < L - 0.02) {
          const w = Math.min(L - x, i === 0 && k % 2 ? 0.45 : 0.75 + 0.6 * rnd(seed + k * 31 + s * 7, i));
          const e = 0.012 * rnd(seed + k, i + s * 9), t = 0.78 + 0.42 * rnd(seed + k * 13 + s, i + 5), g = smooth(0.9, 0, za - wet);
          const col: Vector3 = [c[0] * t * (1 - 0.55 * g), c[1] * t * (1 - 0.42 * g), c[2] * t * (1 - 0.6 * g)];
          const P = (u: number, z: number): Vector3 => [a[0] + d[0] * u + d[1] * e, a[1] + d[1] * u - d[0] * e, z];
          this.face([P(x + 0.012, za), P(x + w - 0.012, za), P(x + w - 0.012, zb), P(x + 0.012, zb)], col, this.m.rough);
          x += w; i++;
        }
      }
    }
    let u = x0, j = 0;
    while (u < x1 - 0.02) {
      const w = Math.min(x1 - u, 1.1 + 0.7 * rnd(seed, j)), t = 0.9 + 0.3 * rnd(seed + 3, j);
      this.face([[u + 0.01, y0, z1], [u + w - 0.01, y0, z1], [u + w - 0.01, y1, z1], [u + 0.01, y1, z1]], [c[0] * t, c[1] * t, c[2] * t], this.m.rough);
      u += w; j++;
    }
  }
  wall(a: Point2, b: Point2, z0: number, z1: number, c: Vector3, holes: WallHole[], mat = this.m.rough, deep = 0.13): void {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), d: Point2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const P = (x: number, z: number, k = 0): Vector3 => [a[0] + d[0] * x - d[1] * k, a[1] + d[1] * x + d[0] * k, z];
    const t = (p: Vector3) => 0.72 + 0.28 * smooth(0, 0.9, p[2] - z0 - (z0 < 0 ? -z0 : 0));
    const quad = (x0: number, x1: number, y0: number, y1: number) => {
      if (x1 - x0 > 0.01 && y1 - y0 > 0.01) this.face([P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], c, mat, t);
    };
    const X = [...new Set(holes.flatMap(h => [h.x0, h.x1]))].sort((p, q) => p - q); let x = 0;
    for (const e of [...X, L]) {
      const m = (x + e) / 2, H = holes.filter(h => h.x0 < m && h.x1 > m).sort((p, q) => p.z0 - q.z0);
      let z = z0; for (const h of H) { quad(x, e, z, h.z0); z = h.z1; } quad(x, e, z, z1); x = e;
    }
    for (const h of holes) {
      const s: Vector3 = [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8], f = h.frame ?? [0.55, 0.53, 0.48], g = deep;
      this.face([P(h.x0, h.z0), P(h.x0, h.z1), P(h.x0, h.z1, g), P(h.x0, h.z0, g)].reverse(), s, mat);
      this.face([P(h.x1, h.z0), P(h.x1, h.z1), P(h.x1, h.z1, g), P(h.x1, h.z0, g)], s, mat);
      this.face([P(h.x0, h.z1), P(h.x1, h.z1), P(h.x1, h.z1, g), P(h.x0, h.z1, g)].reverse(), s, mat);
      this.face([P(h.x0, h.z0), P(h.x1, h.z0), P(h.x1, h.z0, g), P(h.x0, h.z0, g)], [f[0] * 0.9, f[1] * 0.9, f[2] * 0.9], mat);
      if (h.door) { this.face([P(h.x0, h.z0, g), P(h.x1, h.z0, g), P(h.x1, h.z1, g), P(h.x0, h.z1, g)], f, this.m.plain); continue; }
      this.face([P(h.x0, h.z0, g), P(h.x1, h.z0, g), P(h.x1, h.z1, g), P(h.x0, h.z1, g)], [0.03, 0.035, 0.04], this.m.glass);
      const b2 = 0.045, k = g - 0.03;
      const bar = (a0: number, a1: number, c0: number, c1: number) => this.face([P(a0, c0, k), P(a1, c0, k), P(a1, c1, k), P(a0, c1, k)], f, this.m.plain);
      bar(h.x0, h.x1, h.z0, h.z0 + b2); bar(h.x0, h.x1, h.z1 - b2, h.z1); bar(h.x0, h.x0 + b2, h.z0, h.z1); bar(h.x1 - b2, h.x1, h.z0, h.z1);
      const w = h.x1 - h.x0, v = h.z1 - h.z0;
      if (w > 0.7) bar((h.x0 + h.x1) / 2 - 0.02, (h.x0 + h.x1) / 2 + 0.02, h.z0, h.z1);
      if (v > 1) bar(h.x0, h.x1, (h.z0 + h.z1) / 2 - 0.025, (h.z0 + h.z1) / 2 + 0.025);
    }
  }
  slope(e0: Vector3, e1: Vector3, r1: Vector3, r0: Vector3, c: Vector3, courses: number, thick: number, sag: number, seed: number, soft = false): void {
    const mix = (a: Vector3, b: Vector3, t: number): Vector3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const L = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]), S = courses > 1 ? Math.max(1, Math.round(L / (courses > 6 ? 0.8 : 2.5))) : 1;
    const mat = this.m.rough, n = Math.max(1, courses), lift = courses > 1 ? thick : 0;
    const at = (s: number, t: number, up: number): Vector3 => {
      const p = mix(mix(e0, e1, s), mix(r0, r1, s), t);
      p[2] += up - sag * 4 * s * (1 - s) * (0.35 + 0.65 * t) + (soft ? 0.05 * noise(p[0] * 1.4 + seed, p[1] * 1.4, 2) : 0);
      return p;
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < S; i++) {
      const a = i / S, b = (i + 1) / S, t0 = j / n, t1 = (j + 1) / n;
      const k = courses > 1 ? 1 + 0.26 * (rnd(seed + j * 57, i + 3) - 0.5) + 0.20 * noise(i * 0.35 + seed, j * 0.3, 1) - 0.12 * smooth(0.3, 0, t0) : 1 + 0.1 * (rnd(seed, 3) - 0.5);
      const col: Vector3 = [c[0] * k, c[1] * k, c[2] * k];
      this.face([at(a, t0, lift), at(b, t0, lift), at(b, t1, 0.004), at(a, t1, 0.004)], col, mat);
      if (lift) this.face([at(a, t0, 0), at(b, t0, 0), at(b, t0, lift), at(a, t0, lift)], [col[0] * 0.6, col[1] * 0.6, col[2] * 0.6], mat);
    }
  }
  house(
    x0: number, x1: number, y0: number, y1: number, foot: number, eaves: number, pitch: number,
    o: {
      wall: Vector3; roof: Vector3; over: number; thick: number; courses: number; hip?: number; sag?: number;
      seed: number; ridge?: 'x' | 'y'; holes?: (side: number, L: number) => WallHole[];
      soft?: boolean; frame?: Vector3 | null; blind?: boolean[];
    },
  ): number {
    if ((o.ridge ?? 'x') === 'y') {
      const p = new Pen(this.M, this.m, this.w([x0, y1, 0]), [-this.n[0], -this.n[1]]);
      return p.house(0, y1 - y0, 0, x1 - x0, foot, eaves, pitch, {
        ...o, ridge: 'x',
        holes: o.holes ? (s, L) => o.holes!([3, 0, 1, 2][s]!, L) : undefined,
        blind: o.blind ? [3, 0, 1, 2].map(s => o.blind![s]!) : undefined,
      });
    }
    const hy = (y1 - y0) / 2, my = (y0 + y1) / 2, rise = hy * pitch, top = eaves + rise;
    const hip = Math.min((x1 - x0) / 2 - 0.3, (o.hip ?? 0) * hy), C: Point2[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    for (let s = 0; s < 4; s++) {
      if (o.blind?.[s]) continue;
      const a = C[s]!, b = C[(s + 1) % 4]!;
      this.wall(a, b, foot, eaves, o.wall, o.holes?.(s, Math.hypot(b[0] - a[0], b[1] - a[1])) ?? []);
      if (o.frame) this.timbers(a, b, 0.3, eaves, o.frame, o.seed + s);
    }
    if (!hip) {
      this.face([[x1, y0, eaves], [x1, y1, eaves], [x1, my, top]], o.wall, this.m.rough);
      this.face([[x0, y1, eaves], [x0, y0, eaves], [x0, my, top]], o.wall, this.m.rough);
    }
    const v = o.over, vz = v * pitch, g = hip ? v : Math.min(v, 0.3), sag = (o.sag ?? 0) * Math.min(1, (x1 - x0) / 10), th = o.thick;
    const A: Vector3 = [x0 - g, y0 - v, eaves - vz], B: Vector3 = [x1 + g, y0 - v, eaves - vz];
    const D: Vector3 = [x1 + g, y1 + v, eaves - vz], E: Vector3 = [x0 - g, y1 + v, eaves - vz];
    const R0: Vector3 = [hip ? x0 + hip : x0 - g, my, top], R1: Vector3 = [hip ? x1 - hip : x1 + g, my, top];
    const up = (p: Vector3): Vector3 => [p[0], p[1], p[2] + th];
    this.slope(up(A), up(B), up(R1), up(R0), o.roof, o.courses, o.soft ? 0.03 : 0.022, sag, o.seed, o.soft);
    this.slope(up(D), up(E), up(R0), up(R1), o.roof, o.courses, o.soft ? 0.03 : 0.022, sag, o.seed + 9, o.soft);
    if (hip) {
      this.slope(up(B), up(D), up(R1), up(R1), o.roof, o.courses, 0.02, 0, o.seed + 5, o.soft);
      this.slope(up(E), up(A), up(R0), up(R0), o.roof, o.courses, 0.02, 0, o.seed + 6, o.soft);
    }
    const e: Vector3 = [o.roof[0] * 0.55, o.roof[1] * 0.55, o.roof[2] * 0.55];
    const rim = (p: Vector3, q: Vector3) => this.face([p, q, up(q), up(p)], e, this.m.rough);
    rim(A, B); rim(D, E);
    if (!hip) { rim(B, R1); rim(R1, D); rim(E, R0); rim(R0, A); } else { rim(B, D); rim(E, A); }
    this.face([A, E, D, B], [0.05, 0.045, 0.04], this.m.plain);
    if (o.courses > 1) {
      this.box(R0[0], R1[0], my - 0.12, my + 0.12, top + th - 0.05 - sag * 0.6, top + th + (o.soft ? 0.16 : 0.07) - sag * 0.6,
        o.soft ? [o.roof[0] * 0.8, o.roof[1] * 0.8, o.roof[2] * 0.8] : e, this.m.rough);
    }
    return top + th;
  }
  timbers(a: Point2, b: Point2, z0: number, z1: number, c: Vector3, seed: number): void {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), d: Point2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const P = (x: number, z: number): Vector3 => [a[0] + d[0] * x + d[1] * 0.025, a[1] + d[1] * x - d[0] * 0.025, z];
    const bar = (p: [number, number], q: [number, number], w: number) => {
      const u = q[0] - p[0], v = q[1] - p[1], l = Math.hypot(u, v), nx = -v / l * w / 2, nz = u / l * w / 2;
      this.face([P(p[0] - nx, p[1] - nz), P(q[0] - nx, q[1] - nz), P(q[0] + nx, q[1] + nz), P(p[0] + nx, p[1] + nz)], c, this.m.rough);
    };
    const n = Math.max(1, Math.round(L / 1.35));
    for (let i = 0; i <= n; i++) { const x = Math.min(L - 0.1, Math.max(0.1, L * i / n + 0.08 * (rnd(seed, i) - 0.5))); bar([x, z1], [x, z0], 0.19); }
    for (let z = z0 + 0.1; z < z1 + 0.05; z += (z1 - z0 - 0.2) / Math.max(1, Math.round((z1 - z0) / 1.25))) bar([0, z], [L, z + 0.03 * (rnd(seed, z) - 0.5)], 0.17);
    if (L > 3) { bar([0.15, z0 + 0.4 * (z1 - z0)], [L / n, z1 - 0.1], 0.15); bar([L - 0.15, z0 + 0.4 * (z1 - z0)], [L - L / n, z1 - 0.1], 0.15); }
  }
}
