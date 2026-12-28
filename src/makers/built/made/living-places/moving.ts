// source: cloud/buildings 18d744f11 living-places/moving.ts
import { type Affine, Mesh, Rand, Scene, TAU, type Vector3, add, cross, frame, hash4, mad, noise, resmooth, sat, scale, smooth, sub, tube, unit } from '../living-ground/kit.ts';
import { ready } from '../../../life/flora/growth/tree';
import { leaf } from '../../../life/flora/growth/leaf';
import type { Species } from '../../../life/flora/growth/grow';
import type { WindAt } from '../living-ground/plants/sway.ts';
import type { Country } from '../../../life/flora/sites/causes/land';
import type { Wood } from './stand.ts';
import { clumps, count, even } from './points.ts';
const U = (id: number, k: number) => (hash4(id, k, 5, 3) & 0xffffff) / 0x1000000;
export interface Living {
  midges?: number; butterflies?: number; bees?: number; dragonflies?: number; fireflies?: number;
  flock?: number; birds?: number; down?: number; pollen?: number; leaves?: number; wind?: WindAt;
  rain?: number; rings?: number; frogs?: number; dir?: number; shutter?: number; flockAt?: [number, number, number];
}
interface Eye { eye: Vector3; dir: number; half: number }
export const roam = (id: number, t: number, s = 1): Vector3 => {
  const n = (k: number) => 0.55 * (noise(t * s, id % 991, k, 21) + 0.5 * noise(t * s * 2.3, id % 997, k + 5, 22));
  return [n(1), n(2), n(3)];
};
const wingMat = (sc: Scene, n: string, refl: Vector3, tran: Vector3) =>
  sc.material('wing ' + n, () => ({ kind: 0, refl, tran, rough: 0.55, f0: 0.04 }));
const body = (sc: Scene, n: string, refl: Vector3, rough = 0.6) =>
  sc.material('body ' + n, () => ({ kind: 4, refl, rough, f0: 0.04, spot: 0.2 }));
function wing(M: Mesh, pts: [number, number][], up: number, side: number, mat: number, tone: (r: number, k: number) => Vector3): void {
  const c = Math.cos(up), s = Math.sin(up), p = ([x, y]: [number, number], f: number): Vector3 => [x * f, side * y * f * c, y * f * s];
  const b = M.nv, n = pts.length, R = [0, 0.45, 0.8, 1];
  for (const [k, f] of R.entries()) {
    for (let i = 0; i < n; i++) M.vert(p(pts[i]!, f), [0, -side * s, c], f, i / n, tone(f, i / n));
    void k;
  }
  for (let k = 0; k + 1 < R.length; k++) for (let i = 0; i + 1 < n; i++) {
    const a = b + k * n + i; M.tri(a, a + n, a + n + 1, mat); M.tri(a, a + n + 1, a + 1, mat);
  }
}
const KIND: { n: string; refl: Vector3; edge: Vector3; s: number }[] = [
  { n: 'white', refl: [0.62, 0.62, 0.55], edge: [0.35, 0.35, 0.33], s: 1 },
  { n: 'blue', refl: [0.16, 0.27, 0.60], edge: [1.6, 1.4, 1.1], s: 0.62 },
  { n: 'brown', refl: [0.24, 0.105, 0.028], edge: [0.35, 0.35, 0.4], s: 0.9 },
  { n: 'yellow', refl: [0.60, 0.50, 0.075], edge: [0.6, 0.5, 0.4], s: 0.95 },
  { n: 'orange', refl: [0.50, 0.19, 0.030], edge: [0.12, 0.13, 0.2], s: 1.05 },
];
export function butterfly(sc: Scene, kind: number, up: number): number {
  const K = KIND[kind % KIND.length]!, M = new Mesh();
  const w = wingMat(sc, K.n, K.refl, scale(K.refl, 0.45)), b = body(sc, 'fly', [0.05, 0.04, 0.032], 0.9), s = 0.026 * K.s;
  const fore: [number, number][] = [[0.10, 0.02], [0.42, 0.10], [0.80, 0.62], [0.92, 0.98], [0.78, 1.04], [0.42, 0.88], [0.12, 0.62], [-0.02, 0.10]];
  const hind: [number, number][] = [[0.04, 0.02], [0.14, 0.60], [-0.12, 0.80], [-0.46, 0.72], [-0.64, 0.44], [-0.52, 0.14], [-0.14, 0.03]];
  const tone = (f: number): Vector3 => f > 0.9 ? K.edge : [1, 1, 1].map(v => v * (0.8 + 0.25 * f)) as Vector3;
  for (const sd of [-1, 1]) {
    wing(M, fore.map(([x, y]) => [x * s, y * s * 1.05]), up, sd, w, tone);
    wing(M, hind.map(([x, y]) => [x * s, y * s * 0.95]), up * 0.92, sd, w, tone);
  }
  tube(M, Array.from({ length: 9 }, (_, i) => [s * (0.35 - 1.0 * i / 8), 0, -0.0006] as Vector3),
    [0.35, 0.8, 1, 1.05, 0.9, 0.85, 0.75, 0.5, 0.15].map(v => v * s * 0.075), 7, b);
  for (const sd of [-1, 1]) {
    tube(M, [[s * 0.33, 0, 0], [s * 0.6, sd * s * 0.12, s * 0.08], [s * 0.82, sd * s * 0.22, s * 0.12]], [0.0002, 0.00016, 0.0003], 4, b);
  }
  return sc.single(M);
}
export function bee(sc: Scene, big = 1): number {
  const M = new Mesh(), fur = body(sc, 'fur', [0.22, 0.125, 0.035], 0.95), dark = body(sc, 'dark', [0.030, 0.022, 0.016], 0.45);
  const w = wingMat(sc, 'clear', [0.10, 0.10, 0.10], [0.62, 0.62, 0.60]), s = 0.0065 * big, z = Array.from({ length: 15 }, (_, i) => i / 14);
  tube(M, z.map(t => [s * (0.15 - 1.25 * t), 0, -0.15 * s * t * t] as Vector3),
    z.map(t => s * 0.42 * Math.sqrt(Math.max(0.02, 1 - (2 * t - 0.85) ** 2 / 1.35))), 12, fur,
    { tone: i => i % 4 < 2 ? [0.18, 0.16, 0.2] : [1.3, 1.2, 1] });
  tube(M, z.map(t => [s * (0.95 - 0.8 * t), 0, 0.04 * s] as Vector3),
    z.map(t => s * 0.40 * Math.sqrt(Math.max(0.02, 1 - (2 * t - 1) ** 2))), 12, fur, { tone: () => [1.2, 1.1, 0.9] });
  tube(M, z.map(t => [s * (1.35 - 0.45 * t), 0, -0.05 * s] as Vector3),
    z.map(t => s * 0.26 * Math.sqrt(Math.max(0.02, 1 - (2 * t - 1) ** 2))), 10, dark);
  for (const sd of [-1, 1]) {
    wing(M, [[0.1, 0.05], [0.42, 0.7], [0.30, 1.25], [0.02, 1.32], [-0.22, 0.95], [-0.18, 0.3]].map(([x, y]) => [x! * s, y! * s * 1.1] as [number, number]),
      0.45, sd, w, f => f > 0.9 ? [0.7, 0.6, 0.5] : [1, 1, 1]);
    for (let q = 0; q < 3; q++) {
      tube(M, [
        [s * (0.7 - 0.25 * q), sd * 0.3 * s, -0.25 * s],
        [s * (0.65 - 0.35 * q), sd * 0.6 * s, -0.55 * s],
        [s * (0.4 - 0.4 * q), sd * 0.62 * s, -0.95 * s],
      ], [s * 0.05, s * 0.05, s * 0.03], 4, dark);
    }
  }
  return sc.single(M);
}
export function dragonfly(sc: Scene, kind: number): number {
  const M = new Mesh(), b = body(sc, 'dragon' + kind, kind ? [0.10, 0.24, 0.34] : [0.30, 0.055, 0.025], 0.35);
  const w = wingMat(sc, 'net', [0.09, 0.09, 0.085], [0.68, 0.68, 0.64]), z = Array.from({ length: 22 }, (_, i) => i / 21);
  tube(M, z.map(t => [0.018 - 0.062 * t, 0, 0.0014 * Math.sin(t * 5)] as Vector3),
    z.map(t => t < 0.10 ? 0.0028 : t < 0.34 ? 0.0034 : 0.0013 + 0.0004 * Math.sin(t * 40)), 9, b,
    { tone: i => i % 3 ? [1, 1, 1] : [0.35, 0.35, 0.35] });
  for (const sd of [-1, 1]) for (const [x, k] of [[0.010, 0.16], [0.003, -0.12]] as const) {
    const pts = [[0.0015, 0.002], [0.003 + k * 0.012, 0.018], [0.002 + k * 0.03, 0.036], [-0.002 + k * 0.03, 0.040],
      [-0.006 + k * 0.03, 0.034], [-0.008 + k * 0.012, 0.014], [-0.003, 0.002]].map(([a, c]) => [a! + x, c!] as [number, number]);
    wing(M, pts, 0.12, sd, w, f => f > 0.9 ? [0.3, 0.3, 0.3] : [1, 1, 1]);
  }
  return sc.single(M);
}
export function bird(sc: Scene, up: number, kind = 0): number {
  const M = new Mesh(), k: Vector3 = [[0.030, 0.028, 0.030], [0.36, 0.36, 0.38], [0.085, 0.062, 0.042]][kind]! as Vector3;
  const m = body(sc, 'bird' + kind, k, 0.7), z = Array.from({ length: 16 }, (_, i) => i / 15), n = 12;
  tube(M, z.map(t => [0.24 - 0.46 * t, 0, 0.012 * Math.sin(t * 3)] as Vector3),
    z.map(t => 0.062 * Math.max(0.05, Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.92)) ** 0.8) * (t < 0.2 ? 0.75 : 1)), 9, m);
  for (const sd of [-1, 1]) {
    const b = M.nv;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const h = t < 0.42 ? t * Math.sin(up) : 0.42 * Math.sin(up) + (t - 0.42) * Math.sin(up * 0.35 - 0.12);
      const out = t < 0.42 ? t * Math.cos(up) : 0.42 * Math.cos(up) + (t - 0.42) * Math.cos(up * 0.35);
      const c = 0.155 * (1 - 0.72 * t ** 2.2) * (1 + 0.05 * Math.sin(i * 2.4));
      const x = 0.10 + 0.05 * Math.sin(Math.PI * Math.min(1, t * 1.6)) - 0.20 * Math.max(0, t - 0.45) ** 1.3;
      for (let j = 0; j <= 3; j++) {
        const q = j / 3;
        M.vert([x - c * q, sd * (0.03 + 0.50 * out), 0.02 + 0.5 * h + 0.018 * Math.sin(Math.PI * q)], [0, 0, 1], q, t,
          kind === 1 && t > 0.82 ? [0.15, 0.15, 0.15] : [1, 1, 1]);
      }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) {
      const a = b + i * 4 + j; M.tri(a, a + 4, a + 5, m); M.tri(a, a + 5, a + 1, m);
    }
  }
  const b = M.nv;
  for (let i = 0; i <= 4; i++) {
    const y = i / 4 - 0.5;
    M.vert([-0.16, y * 0.04, 0.012], [0, 0, 1], 0, 0);
    M.vert([-0.35 - 0.02 * Math.cos(y * 3), y * 0.17, 0.012], [0, 0, 1], 0, 0);
  }
  for (let i = 0; i < 4; i++) { const a = b + 2 * i; M.tri(a, a + 1, a + 3, m); M.tri(a, a + 3, a + 2, m); }
  resmooth(M); return sc.single(M);
}
const facing = (d: Vector3, roll = 0): [Vector3, Vector3, Vector3] => {
  const x = unit(d), s = unit(cross([0, 0, 1], x)), u = cross(x, s), c = Math.cos(roll), k = Math.sin(roll);
  return [x, add(scale(s, c), scale(u, k)), add(scale(u, c), scale(s, -k))];
};
// source: Ballerini 2008; Cavagna 2008 (flock aspect and spacing)
export function flockAt(i: number, n: number, t: number, seed: number, gap = 1.3): Vector3 {
  const v = n * gap ** 3 * 1.8, h = Math.cbrt(v / (2.8 * 5.6));
  const u = U(i + seed * 7919, 1), w = TAU * U(i + seed * 7919, 2), z = 2 * U(i + seed * 7919, 3) - 1, r = Math.sqrt(u);
  const a = 5.6 * h / 2 * r * Math.cos(w), b = 2.8 * h / 2 * r * Math.sin(w), c = h / 2 * z * Math.sqrt(1 - r * r * 0.8);
  const q = 0.22 * t, tilt = 0.4 * noise(q, 1, 1, seed), bend = 0.02 * noise(q * 1.3, 4, 1, seed) / h;
  const wave = 0.22 * h * noise(a / (3 * h) + q, b / (2 * h), q, seed + 3), j = roam(i + seed, t, 0.45);
  return [
    a + 0.35 * gap * j[0],
    b * Math.cos(tilt) - c * Math.sin(tilt) + 0.35 * gap * j[1],
    c * Math.cos(tilt) + b * Math.sin(tilt) + bend * a * a + wave + 0.35 * gap * j[2],
  ];
}
// source: Belmonte 1998 (flutter vs tumble at Froude number 0.67)
export function fallAt(id: number, t: number, top: number, floor: number, wind: [number, number], long: boolean): { p: Vector3; tilt: Vector3; done: boolean } {
  const v = 0.7 + 0.8 * U(id, 1), T = (top - floor) / v, s = (t + 60 * U(id, 2)) % (T + 6), done = s > T, h = Math.min(s, T);
  const w = 3.2 + 2.6 * U(id, 3), A = (long ? 0.05 : 0.16) * (0.6 + 0.8 * U(id, 4)), a = TAU * U(id, 5), sw = Math.sin(w * h);
  return {
    p: [wind[0] * 0.8 * h + A * sw * Math.cos(a), wind[1] * 0.8 * h + A * sw * Math.sin(a), Math.max(floor + 0.012, top - v * h + 0.06 * Math.cos(2 * w * h))],
    tilt: long ? [Math.cos(9 * h + a), 0.3, Math.sin(9 * h + a)] : [0.75 * Math.cos(w * h) * Math.cos(a), 0.75 * Math.cos(w * h) * Math.sin(a), 1],
    done,
  };
}
export function life(sc: Scene, L: Country, W: Wood | null, o: Living & Eye, t: number): Record<string, number> {
  const n: Record<string, number> = {}, e = o.eye, ca = Math.cos(o.dir), sa = Math.sin(o.dir);
  const say = (k: string) => n[k] = (n[k] ?? 0) + 1, wind = (x: number, y: number): [number, number] => o.wind ? o.wind(x, y, t) : [0.6, 0.2];
  const sh = o.shutter ?? 1 / 250, ahead = (r: number, s: number): [number, number] => [e[0] + ca * r - sa * s, e[1] + sa * r + ca * s];
  const ground = (x: number, y: number) => Math.max(L.high(x, y, 0.3), L.water ?? -1e9);
  const smear = (id: (q: number) => number, at: (t: number) => Affine, tint: Vector3 = [1, 1, 1], k = 4) => {
    for (let q = 0; q < k; q++) sc.put(id(q), at(t + sh * (q + 0.5) / k), tint, [q / k, (q + 1) / k]);
  };
  if (o.midges) {
    const M = new Mesh(), m = body(sc, 'midge', [0.05, 0.045, 0.04], 0.5), w = wingMat(sc, 'gnat', [0.32, 0.32, 0.30], [0.5, 0.5, 0.48]);
    tube(M, [[0.0024, 0, 0], [0, 0, 0.0004], [-0.0034, 0, -0.0003]], [0.0005, 0.0007, 0.0002], 5, m);
    for (const s of [-1, 1]) wing(M, [[0, 0], [0.001, 0.0028], [-0.0014, 0.0032], [-0.0022, 0.001]], 0.7, s, w, () => [1, 1, 1]);
    const id = sc.single(M);
    for (let s = 0; s < o.midges; s++) {
      // source: Kelley and Ouellette 2013 (midge swarm constant number density)
      const [x, y] = ahead(3.5 + 13 * U(s, 71), (U(s, 72) - 0.5) * 8), z = ground(x, y) + 1.4 + 1.2 * U(s, 73);
      const N = 70 + Math.floor(150 * U(s, 74)), R = 0.032 * Math.cbrt(N) * 1.6;
      for (let i = 0; i < N; i++) {
        const q = s * 1009 + i;
        const at = (tt: number): Affine => {
          const a = roam(q, tt, 0.9), f = 1.3 + 0.9 * U(q, 4);
          const p: Vector3 = [
            x + R * (a[0] + 0.55 * Math.sin(f * tt * 3 + q)),
            y + R * (a[1] + 0.55 * Math.cos(f * tt * 2.6 + q * 1.7)),
            z + 1.5 * R * (a[2] + 0.4 * Math.sin(f * tt * 2.2 + q * 0.7)),
          ];
          const [A, B, C] = facing([Math.cos(q + tt * 2), Math.sin(q + tt * 2), 0.1]);
          return frame(A, B, C, p, 1);
        };
        smear(() => id, at); say('midges');
      }
    }
  }
  for (let i = 0; i < (o.butterflies ?? 0); i++) {
    const k = Math.floor(U(i, 81) * 5), [x, y] = ahead(1.5 + 14 * U(i, 82) ** 1.4, (U(i, 83) - 0.5) * (2 + 11 * U(i, 82)));
    const sit = U(i, 84) < 0.3, hz = 10 + 3 * U(i, 85), lib = new Map<number, number>();
    const path = (tt: number): Vector3 => {
      const a = roam(i + 300, tt, 0.28), b = roam(i + 400, tt, 1.7);
      return [x + 2.6 * a[0] + 0.16 * b[0], y + 2.6 * a[1] + 0.16 * b[1], ground(x, y) + 0.55 + 0.45 * (1 + a[2]) + 0.12 * b[2]];
    };
    const beat = (tt: number) => sit ? 1.35 - 0.5 * Math.max(0, Math.sin(tt * 1.1 + i)) : 0.35 + 0.95 * Math.sin(TAU * hz * tt + i);
    const fly = (u: number) => {
      const q = Math.round(u * 6); let v = lib.get(q);
      if (v === undefined) { v = butterfly(sc, k, q / 6); lib.set(q, v); }
      return v;
    };
    smear(q => fly(beat(t + sh * (q + 0.5) / 4)), tt => {
      const p = sit ? path(Math.floor(t / 7) * 7) : path(tt), q = path(tt + 0.05);
      const d = sit ? [Math.cos(i), Math.sin(i), 0.3] as Vector3 : sub(q, path(tt));
      const [A, B, C] = facing([d[0], d[1], d[2] * 0.4 + 1e-4], 0.3 * Math.sin(tt * 3 + i));
      return frame(A, B, C, p, 1);
    });
    say('butterflies');
  }
  if (o.bees) {
    const B = [bee(sc), bee(sc, 1.9)];
    for (let i = 0; i < o.bees; i++) {
      const [x, y] = ahead(0.9 + 8 * U(i, 91) ** 1.5, (U(i, 92) - 0.5) * (1 + 8 * U(i, 91))), stay = 2.2 + 3 * U(i, 93);
      const at = (tt: number): Affine => {
        const s = Math.floor(tt / stay), f = tt / stay - s, g = smooth(0.55, 1, f);
        const P = (k: number): Vector3 => {
          const a = x + 1.1 * (U(i * 31 + k, 1) - 0.5), b = y + 1.1 * (U(i * 31 + k, 2) - 0.5);
          return [a, b, ground(a, b) + 0.34 + 0.22 * U(i * 31 + k, 3)];
        };
        const a = P(s), b = P(s + 1), j = roam(i, tt, 2.5);
        const p: Vector3 = [
          a[0] + (b[0] - a[0]) * g + 0.02 * j[0],
          a[1] + (b[1] - a[1]) * g + 0.02 * j[1],
          a[2] + (b[2] - a[2]) * g + 0.25 * Math.sin(Math.PI * g) * 0.4 + 0.015 * j[2],
        ];
        const [A, C, D] = facing([b[0] - a[0], b[1] - a[1], 0.12]);
        return frame(A, C, D, p, 1);
      };
      smear(() => B[i & 1]!, at); say('bees');
    }
  }
  if (o.dragonflies) {
    const D = [dragonfly(sc, 0), dragonfly(sc, 1)];
    for (let i = 0; i < o.dragonflies; i++) {
      const [x, y] = ahead(1.6 + 8 * U(i, 95), (U(i, 96) - 0.5) * 6);
      const at = (tt: number): Affine => {
        const P = (q: number): Vector3 => {
          const a = roam(i + 700, Math.floor(q) * 0.7 + smooth(0.7, 1, q % 1) * 0.7, 1);
          return [x + 2.2 * a[0], y + 2.2 * a[1], ground(x, y) + 0.7 + 0.35 * a[2]];
        };
        const p = P(tt / 1.6 + i), q = P(tt / 1.6 + i + 0.4), [A, B, C] = facing([q[0] - p[0] + 0.01, q[1] - p[1], 0.02]);
        return frame(A, B, C, p, 1.15);
      };
      smear(() => D[i & 1]!, at); say('dragonflies');
    }
  }
  if (o.fireflies) {
    const M = new Mesh(), g = sc.material('lamp', () => ({ kind: 5, refl: [0.55, 1.0, 0.10], rough: 1 })), z = [0, 1, 2, 3, 4, 5, 6];
    tube(M, z.map(i => [0.0035 - 0.007 * i / 6, 0, 0] as Vector3), z.map(i => 0.0022 * Math.sqrt(Math.max(0.05, 1 - (i / 3 - 1) ** 2))), 8, g);
    const id = sc.single(M);
    for (let i = 0; i < o.fireflies; i++) {
      // source: Photinus pyralis flash 0.7 s / 5-6 s (search)
      const r = 2 + 55 * U(i, 97) ** 0.8, [x, y] = ahead(r, (U(i, 98) - 0.5) * 2 * r * Math.tan(o.half));
      const T = 5.5 + 1.2 * U(i, 99), f = (t + T * U(i, 100)) % T, on = f < 0.75 ? Math.sin(Math.PI * f / 0.75) : 0;
      if (on <= 0.02) continue;
      for (let q = 0; q < 10; q++) {
        const s = f * (q + 0.5) / 10, a = roam(i + 900, t, 0.15);
        const p: Vector3 = [x + 1.5 * a[0] + 0.55 * s, y + 1.5 * a[1] + 0.25 * Math.sin(s * 4), ground(x, y) + 0.7 + 0.8 * U(i, 101) + 0.7 * (s - 0.35) ** 2 * 1.6];
        sc.put(id, [1.4, 0, 0, p[0], 0, 1.4, 0, p[1], 0, 0, 1.4, p[2]],
          [on * Math.sin(Math.PI * (q + 0.5) / 10) + 0.1, on, on], [q / 10, (q + 1) / 10]);
      }
      say('fireflies lit');
    }
  }
  const wings = new Map<string, number>();
  const birdOf = (up: number, k: number) => {
    const q = Math.round(up * 5), key = `${q}/${k}`; let v = wings.get(key);
    if (v === undefined) { v = bird(sc, q / 5, k); wings.set(key, v); }
    return v;
  };
  if (o.flock) {
    const F = o.flockAt ?? [110, 10, 42], N = o.flock, dir = o.dir ?? o.dir!, h = (dir ?? 0) + 1.35, sp = 11;
    const at = (i: number, tt: number): Vector3 => {
      const q = flockAt(i, N, tt, 5), c = Math.cos(h), s = Math.sin(h), [x, y] = ahead(F[0], F[1]);
      return [x + c * (sp * (tt - 3) + q[0]) - s * q[1], y + s * (sp * (tt - 3) + q[0]) + c * q[1], e[2] + F[2] + q[2]];
    };
    for (let i = 0; i < N; i++) {
      const p = at(i, t), d = sub(at(i, t + 0.1), p), [A, B, C] = facing(d, 0.5 * noise(t * 0.7, i * 0.02, 1, 8));
      sc.put(birdOf(U(i, 5) < 0.2 ? 0.1 : 0.75 * Math.sin(TAU * 9 * t + 6.28 * U(i, 6)), 0), frame(A, B, C, p, 0.37));
      say('birds');
    }
  }
  for (let i = 0; i < (o.birds ?? 0); i++) {
    const big = U(i, 60) < 0.4, [x, y] = ahead(30 + 120 * U(i, 61), (U(i, 62) - 0.5) * 90), h = TAU * U(i, 63), v = big ? 12 : 9;
    const at = (tt: number): Vector3 => {
      const s = v * (tt - 2), r = big ? 60 : 400;
      return [x + r * Math.sin(s / r + h), y - r * Math.cos(s / r + h), e[2] + 9 + 32 * U(i, 64) + (big ? 0 : 1.2 * Math.sin(tt * 2.2 + i))];
    };
    const p = at(t), d = sub(at(t + 0.05), p), [A, B, C] = facing(d, big ? 0.45 : 0);
    sc.put(birdOf(big ? 0.12 : 0.7 * Math.sin(TAU * (big ? 3 : 7) * t + i), big ? 2 : 0), frame(A, B, C, p, big ? 1.25 : 0.34));
    say('birds');
  }
  if (o.down || o.pollen) {
    const M = new Mesh(), silk = wingMat(sc, 'down', [0.62, 0.62, 0.60], [0.30, 0.30, 0.29]);
    const nut = body(sc, 'pip', [0.12, 0.08, 0.05]), R = new Rand(5);
    for (let i = 0; i < 46; i++) {
      const a = TAU * R.u(), h = 0.15 + 0.9 * R.u(), d: Vector3 = [Math.cos(a) * Math.cos(h), Math.sin(a) * Math.cos(h), Math.sin(h)];
      tube(M, [[0, 0, 0], scale(d, 0.0075)], [0.00009, 0.00005], 3, silk);
    }
    tube(M, [[0, 0, 0], [0, 0, -0.009], [0, 0, -0.012]], [0.0001, 0.00035, 0.0001], 4, nut);
    const id = sc.single(M), D = new Mesh(), dust = wingMat(sc, 'pollen', [0.62, 0.56, 0.34], [0.34, 0.31, 0.20]);
    tube(D, [[-0.00035, 0, 0], [0, 0, 0], [0.00035, 0, 0]], [0.0002, 0.0004, 0.0002], 5, dust);
    const mote = sc.single(D);
    const box = (per: number, far: number, obj: number, k: string, s: number) => {
      const V = 2 * far * 2 * far * 3.2, N = Math.min(9000, Math.round(per * V)), w = wind(e[0], e[1]);
      for (let i = 0; i < N; i++) {
        const a = roam(i + k.length * 1000, t, 0.6), g = 2 * far, wr = (v: number) => ((v % g) + g) % g - far;
        const x = wr(U(i, 41) * g + 0.55 * w[0] * t + 0.4 * a[0]), y = wr(U(i, 42) * g + 0.55 * w[1] * t + 0.4 * a[1]);
        const z = 0.1 + 3.1 * U(i, 43) + 0.25 * a[2], r = Math.hypot(x, y);
        if (r < 0.35 || (x * ca + y * sa) / r < Math.cos(o.half + 0.1)) continue;
        const q = i * 1.7 + t * (0.5 + U(i, 44)), [A, B, C] = facing([Math.cos(q), Math.sin(q), 0.4 * a[2]]);
        sc.put(obj, frame(A, B, C, [e[0] + x, e[1] + y, ground(e[0] + x, e[1] + y) + z], s * (0.7 + 0.6 * U(i, 45))));
        say(k);
      }
    };
    if (o.down) box(o.down, 14, id, 'seeds', 1.3);
    if (o.pollen) box(o.pollen, 7, mote, 'pollen', 1);
  }
  if (o.rain) {
    const M = new Mesh(), m = wingMat(sc, 'drop', [0.10, 0.105, 0.11], [0.55, 0.56, 0.58]), L0 = 8.2 * Math.max(sh, 1 / 160);
    tube(M, [[0, 0, 0], [0, 0, L0 / 2], [0, 0, L0]], [0.0004, 0.0008, 0.0004], 4, m);
    const id = sc.single(M), far = 11, N = Math.min(26000, Math.round(o.rain * 4 * far * far * 7)), w = wind(e[0], e[1]);
    for (let i = 0; i < N; i++) {
      const g = 2 * far, wr = (v: number, k: number) => ((v % k) + k) % k;
      const x = wr(U(i, 31) * g + 0.8 * w[0] * t, g) - far, y = wr(U(i, 32) * g + 0.8 * w[1] * t, g) - far, r = Math.hypot(x, y);
      if (r < 0.5 || (x * ca + y * sa) / r < Math.cos(o.half + 0.1)) continue;
      const z = wr(U(i, 33) * 7 - 8.2 * t, 7), s = 0.7 + 0.6 * U(i, 34);
      sc.put(id, [s, 0, w[0] * 0.1, e[0] + x, 0, s, w[1] * 0.1, e[1] + y, 0, 0, s, ground(e[0] + x, e[1] + y) + z]);
      say('rain drops');
    }
  }
  if (o.leaves && W) {
    const near = W.stems.filter(s => !s.bush && !s.snag && s.age > 0.4 && !s.S.evergreen && Math.hypot(s.x - e[0], s.y - e[1]) < 34);
    if (near.length) {
      const lib = new Map<string, number>();
      const of = (S: Species) => {
        let v = lib.get(S.name);
        if (v === undefined) {
          const k = ready(sc, S, { autumn: 0.6, skin: 4 }), M = new Mesh();
          leaf(M, S.leaf, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], k.leaf);
          v = sc.single(M); lib.set(S.name, v);
        }
        return v;
      };
      for (let i = 0; i < o.leaves; i++) {
        const s = near[Math.floor(U(i, 51) * near.length)]!, r = s.R * Math.sqrt(U(i, 52)), a = TAU * U(i, 53);
        const x = s.x + r * Math.cos(a), y = s.y + r * Math.sin(a), H = s.S.H * Math.min(1, s.age ** 0.5);
        const top = s.z + H * (0.4 + 0.45 * U(i, 54)), q = fallAt(i, t, top, ground(x, y), wind(x, y), s.S.leaf.L / s.S.leaf.W > 4);
        const z = unit(q.tilt), X = unit(cross([Math.cos(i + (q.done ? 0 : t)), Math.sin(i + (q.done ? 0 : t)), 0.1], z)), Y = cross(z, X);
        sc.put(of(s.S), frame(X, Y, z, [x + q.p[0], y + q.p[1], q.p[2]], 1));
        say('leaves falling');
      }
    }
  }
  void clumps; void count; void even; void mad; void sat; return n;
}
export function rings(x: number, y: number, t: number, src: { x: number; y: number; t: number; a: number }[]): [number, number] {
  let gx = 0, gy = 0;
  for (const s of src) {
    const T = t - s.t; if (T <= 0 || T > 9) continue;
    const dx = x - s.x, dy = y - s.y, r = Math.hypot(dx, dy) + 1e-6;
    for (const l of [0.05, 0.09, 0.16]) {
      const k = TAU / l, w = Math.sqrt(9.81 * k + 7.3e-5 * k ** 3), cg = (9.81 + 3 * 7.3e-5 * k * k) / (2 * w);
      const d = r - cg * T, W = 0.5 * l + 0.05 * T, A = s.a * Math.exp(-((d / W) ** 2)) / Math.sqrt(1 + 8 * r) * Math.exp(-T * 0.32);
      const g = -A * k * Math.sin(k * r - w * T);
      gx += g * dx / r; gy += g * dy / r;
    }
  }
  return [gx, gy];
}
