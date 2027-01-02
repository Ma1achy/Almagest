// source: cloud/settlements d2f53bc62 settlements/mass.ts
import { lotRoll as rnd } from '../../settlements/town/variation';
import { Mesh, type Vector3 } from '../ground/kit.ts';
import type { Lot } from './towns.ts';
import type { Point2 } from '../../../life/alien/town-plans/plot.ts';
import { sat } from './land/index.ts';
import { block } from './plan.ts';
import { type Mats, Pen, type WallHole } from './pen.ts';
type Look = {
  wall: Vector3; roof: Vector3; pitch: number; over: number; thick: number; soft: boolean;
  frame: Vector3 | null; hip: number; high: number; win: [number, number]; sag: number; paint: Vector3;
};
export function look(l: Lot, _year: number, g: { stone: number; clay: number; dry: number; warm: number }): Look {
  const u = (k: number) => rnd(l.id, k + 20), v = 0.85 + 0.3 * u(1), S = (c: Vector3, k = v): Vector3 => [c[0] * k, c[1] * k, c[2] * k], b = l.year;
  if (g.dry > 0.6) {
    return {
      wall: S(u(2) < 0.3 ? [0.62, 0.55, 0.44] : [0.40, 0.29, 0.19]), roof: [0.42, 0.33, 0.24],
      pitch: 0, over: 0, thick: 0.1, soft: true, frame: null, hip: 0, high: 3.3, win: [0.6, 0.8], sag: 0, paint: [0.12, 0.22, 0.28],
    };
  }
  if (g.warm > 0.6) {
    return {
      wall: S(u(2) < 0.5 ? [0.20, 0.13, 0.08] : [0.33, 0.26, 0.17]), roof: S(u(3) < 0.7 ? [0.20, 0.16, 0.10] : [0.25, 0.10, 0.06]),
      pitch: 0.85, over: 1.1, thick: 0.28, soft: true, frame: [0.10, 0.065, 0.04], hip: u(4) < 0.4 ? 0.7 : 0, high: 2.6, win: [0.8, 0.8], sag: 0.12, paint: [0.15, 0.1, 0.06],
    };
  }
  const brick: Vector3 = u(9) < 0.75 ? [0.27, 0.105, 0.065] : [0.40, 0.31, 0.19];
  const stone: Vector3 = g.stone > 0.5 ? [0.38, 0.33, 0.25] : [0.27, 0.25, 0.23];
  if (b < 1600) {
    const s = u(2) < 0.18 + 0.5 * g.stone * (0.5 + l.wealth);
    const tile = l.wealth > 0.5 && u(3) < 0.6 || l.storeys > 2 && u(3) < 0.7;
    return {
      wall: s ? S(stone) : S(u(4) < 0.55 ? [0.58, 0.53, 0.43] : u(4) < 0.8 ? [0.50, 0.38, 0.22] : [0.34, 0.27, 0.19]),
      roof: tile ? S(u(5) < 0.6 ? [0.23, 0.095, 0.055] : [0.17, 0.16, 0.14]) : S([0.25, 0.20, 0.135], 0.75 + 0.5 * u(6)),
      pitch: tile ? 1.15 : 1.25, over: tile ? 0.3 : 0.5, thick: tile ? 0.10 : 0.34, soft: !tile,
      frame: s ? null : [0.085, 0.066, 0.05], hip: !tile && u(7) < 0.5 ? 0.75 : 0, high: l.storeys > 1.5 ? 2.5 : 2.3, win: [0.7, 0.75], sag: 0.16, paint: [0.12, 0.09, 0.06],
    };
  }
  if (b < 1800) {
    return {
      wall: S(u(2) < 0.4 * g.stone + 0.2 ? stone : u(2) < 0.8 ? brick : [0.60, 0.57, 0.49]),
      roof: S(u(3) < 0.55 ? [0.24, 0.10, 0.06] : [0.12, 0.125, 0.135]),
      pitch: 0.95, over: 0.25, thick: 0.1, soft: false, frame: null, hip: 0, high: 2.8, win: [0.95, 1.5], sag: 0.05, paint: [0.6, 0.58, 0.52],
    };
  }
  const slate: Vector3 = [0.105, 0.11, 0.125], tile: Vector3 = [0.25, 0.10, 0.06];
  return {
    wall: S(l.plan === 'semi' ? (u(2) < 0.45 ? [0.58, 0.54, 0.46] : brick) : brick), roof: S(l.plan === 'semi' ? tile : slate),
    pitch: 0.75, over: 0.28, thick: 0.09, soft: false, frame: null, hip: l.plan === 'semi' ? 1 : 0, high: 2.85,
    win: [1.0, 1.6], sag: 0.01, paint: u(8) < 0.6 ? [0.62, 0.60, 0.55] : [0.10, 0.16, 0.14],
  };
}
const holes = (l: Lot, K: Look, storeys: number, foot: number, side: number, L: number, front: number, level: number, shop: boolean): WallHole[] => {
  if (level > 1 || side % 2 && storeys < 3 && rnd(l.id, side) < 0.6) return [];
  const o: WallHole[] = [], [w, h] = K.win, n = Math.max(1, Math.floor(L / (w + (K.frame ? 1.9 : 1.35))));
  const d = side === front ? Math.floor(rnd(l.id, 31) * n) : -1;
  for (let s = 0; s < Math.ceil(storeys); s++) {
    const z = s * K.high + (K.high - h) * 0.52;
    for (let i = 0; i < n; i++) {
      const c = L * (i + 0.5) / n;
      if (s === 0 && i === d) {
        o.push({
          x0: c - 0.46, x1: c + 0.46, z0: Math.max(foot, 0.05), z1: 2.05, door: true,
          frame: [0.07 + 0.2 * rnd(l.id, 32), 0.06 + 0.09 * rnd(l.id, 33), 0.05 + 0.08 * rnd(l.id, 34)],
        });
        continue;
      }
      if (s + 0.6 > storeys) continue;
      if (K.frame && rnd(l.id * 7 + s, i + side * 5) < 0.35) continue;
      const big = shop && s === 0 && side === front ? 1.55 : 1;
      o.push({ x0: Math.max(0.15, c - w / 2 * big), x1: Math.min(L - 0.15, c + w / 2 * big), z0: z, z1: z + h, frame: K.paint });
    }
  }
  return o;
};
export function mass(
  M: Mesh, m: Mats, l: Lot, year: number, level: number, ground: (x: number, y: number) => number,
  g: { stone: number; clay: number; dry: number; warm: number }, behind = false,
): Vector3[] {
  const K = look(l, year, g), smoke: Vector3[] = [];
  if (g.dry > 0.5 && !l.use.startsWith('sacred')) { yardHouse(M, m, l, K, level, ground); return smoke; }
  const B = block(l), u = (k: number) => rnd(l.id, k);
  B.forEach((q, bi) => {
    if (behind && (!bi || l.use !== 'home-farm')) return;
    const o = q[0]!, L = Math.hypot(q[1]![0] - o[0], q[1]![1] - o[1]), W = Math.hypot(q[3]![0] - o[0], q[3]![1] - o[1]);
    if (L < 1.5 || W < 1.5) return;
    const zs = q.map(p => ground(...p)), z = Math.max(...zs) - 0.05 + (l.plan === 'row' && year < 1600 ? 0.05 : 0.2);
    const foot = Math.min(...zs) - z - 0.4, P = new Pen(M, m, [o[0], o[1], z], [(q[1]![0] - o[0]) / L, (q[1]![1] - o[1]) / L]);
    if (l.use.startsWith('sacred') && g.warm > 0.5) {
      if (bi) return;
      const w = Math.min(L, 13), d = Math.min(W * 1.3, 10), c: Vector3 = [0.13, 0.115, 0.105];
      const R = { wall: [0.33, 0.12, 0.07] as Vector3, roof: c, over: 1.7, thick: 0.22, courses: level ? 2 : 14, seed: l.id, hip: 0.8, sag: -0.25 };
      P.box(-1.5, w + 1.5, -1.5, d + 1.5, foot, 0.7, [0.3, 0.29, 0.26], m.rough);
      P.house(0, w, 0, d, 0.7, 4.4, 0.75, { ...R, frame: [0.09, 0.05, 0.035] });
      P.house(w * 0.2, w * 0.8, d * 0.2, d * 0.8, 5.5, 8.2, 0.85, R);
      return;
    }
    if (l.use.startsWith('sacred') && g.dry > 0.5) {
      const c: Vector3 = [0.58, 0.52, 0.42];
      if (bi === 0) {
        const w = Math.min(L, 22); P.box(0, w, 0, W + 4, foot, 6.5, c, m.rough);
        const r = Math.min(w, W + 4) * 0.33, cx = w / 2, cy = W / 2 + 2, n = level ? 10 : 24, k = level ? 4 : 9;
        for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) {
          const a = 6.2832 * i / n, b = 6.2832 * (i + 1) / n, t = 1.5708 * j / k, s = 1.5708 * (j + 1) / k;
          const pt = (A: number, T: number): Vector3 => [cx + r * Math.cos(T) * Math.cos(A), cy + r * Math.cos(T) * Math.sin(A), 7.6 + r * 1.08 * Math.sin(T)];
          P.face([pt(a, t), pt(b, t), pt(b, s), pt(a, s)], [0.50, 0.50, 0.46], m.plain);
        }
        P.box(cx - r, cx + r, cy - r, cy + r, 6.4, 7.6, c, m.rough);
        P.box(w - 2.4, w + 1.2, -1.4, 2.2, foot, 21, c, m.rough);
        P.box(w - 3, w + 1.8, -2, 2.8, 21, 21.6, c, m.rough);
        P.box(w - 1.8, w + 0.6, -0.8, 1.6, 21.6, 25, c, m.rough);
      }
      return;
    }
    const edges: [Point2, Point2, number][] = [[[0, 0], [L, 0], 0], [[L, 0], [L, W], 1], [[L, W], [0, W], 2], [[0, W], [0, 0], 3]];
    if (l.use.startsWith('sacred')) {
      const S: Vector3 = g.stone > 0.4 ? [0.40, 0.35, 0.27] : [0.30, 0.28, 0.25], big = l.use === 'sacred-great', e = big ? 13 : 6.2;
      if (bi === 0) {
        P.house(0, L, 0, W, foot, e, big ? 1.3 : 1.1, {
          wall: S, roof: [0.15, 0.155, 0.16], over: 0.25, thick: 0.12, courses: level ? 1 : 22, seed: l.id, sag: 0.03,
          holes: (s, a) => {
            const n = Math.floor(a / 3.6);
            return s % 2 ? (level ? [] : [{ x0: a / 2 - 1.1, x1: a / 2 + 1.1, z0: 2, z1: e - 0.6, frame: S }])
              : Array.from({ length: n }, (_, i) => ({ x0: a * (i + 0.5) / n - 0.5, x1: a * (i + 0.5) / n + 0.5, z0: e * 0.3, z1: e * 0.82, frame: S }));
          },
        });
        if (!level || big) for (const y of [-0.8, W]) for (let i = 0; i <= Math.floor(L / 3.6); i++) {
          P.box(L * i / Math.floor(L / 3.6) - 0.35, L * i / Math.floor(L / 3.6) + 0.35, y, y + 0.8, foot, e * 0.75, S, m.rough);
        }
      } else {
        const H = big ? 34 : 13.5;
        for (const [a, b, s] of edges) {
          const hs: WallHole[] = level > 1 ? [] : [
            { x0: L / 2 - 0.55, x1: L / 2 + 0.55, z0: H - 4, z1: H - 1.6, frame: [0.12, 0.10, 0.08] },
            ...(s === 3 ? [{ x0: L / 2 - 0.8, x1: L / 2 + 0.8, z0: 0.05, z1: 2.7, door: true, frame: [0.09, 0.06, 0.04] as Vector3 }] : []),
          ];
          P.wall(a, b, foot, H, S, hs);
        }
        P.face([[0, 0, H], [L, 0, H], [L, W, H], [0, W, H]], [0.2, 0.2, 0.2], m.rough);
        if (big || l.id % 3 === 0) {
          const c: Vector3 = [L / 2, W / 2, H + (big ? 26 : 12)];
          const r: Point2[] = [[0.3, 0.3], [L - 0.3, 0.3], [L - 0.3, W - 0.3], [0.3, W - 0.3]];
          r.forEach((p, i) => { const n = r[(i + 1) % 4]!; P.face([[p[0], p[1], H], [n[0], n[1], H], c], [0.16, 0.165, 0.17], m.rough); });
        } else for (let i = 0; i < 4; i++) for (const y of [0, W - 0.4]) {
          P.box(L * (i + 0.2) / 4, L * (i + 0.8) / 4, y, y + 0.4, H, H + 0.8, S, m.rough);
          P.box(y ? L - 0.4 : 0, y ? L : 0.4, W * (i + 0.2) / 4, W * (i + 0.8) / 4, H, H + 0.8, S, m.rough);
        }
      }
      return;
    }
    if (l.plan === 'tower' || l.plan === 'slab' || l.plan === 'court') { tall(P, l, L, W, foot, bi, level); return; }
    if (l.plan === 'shed') {
      const n = Math.max(1, Math.round(W / 14)), wall: Vector3 = l.year < 1930 ? K.wall : [0.45, 0.46, 0.46];
      for (let i = 0; i < n; i++) P.house(0, L, W * i / n, W * (i + 1) / n, foot, l.year < 1930 ? 9 : 8, l.year < 1930 ? 0.55 : 0.2, {
        wall, roof: l.year < 1930 ? [0.11, 0.115, 0.125] : [0.36, 0.38, 0.40], over: 0.2, thick: 0.1, courses: level ? 1 : 10, seed: l.id + i,
        blind: [i > 0, false, i < n - 1, false],
        holes: (s, a) => level > 1 || s % 2 ? [] : Array.from({ length: Math.floor(a / 4) * 2 }, (_, k) => {
          const N = Math.floor(a / 4), c = a * ((k % N) + 0.5) / N, z0 = k < N ? 1.2 : 5;
          return { x0: c - 1.1, x1: c + 1.1, z0, z1: z0 + 2.6, frame: [0.3, 0.32, 0.3] as Vector3 };
        }),
      });
      if (l.year < 1930 && u(5) < 0.6) stack(P, L * 0.85, W * 0.9, foot, 26 + 24 * u(6), level);
      return;
    }
    const barn = bi > 0, st = barn ? (l.plan === 'row' ? 1 : Math.max(1, l.storeys - 1)) : l.storeys + (l.plan === 'row' && l.closed && u(8) < 0.3 ? 1 : 0);
    const eaves = Math.max(1.9, st * K.high * (l.storeys < 2 && !barn ? 0.72 : 1) * (0.94 + 0.12 * u(9)));
    const ridge = l.closed && year < 1700 && !barn && L < 9 && u(10) < 0.6 ? 'y' as const : L >= W ? 'x' as const : 'y' as const;
    const wall: Vector3 = barn && l.plan === 'row' && u(11) < 0.6 ? [0.16, 0.12, 0.08] : K.wall;
    if (K.pitch === 0) {
      P.box(0, L, 0, W, foot, eaves + 0.15, wall, m.rough);
      if (level < 2) {
        for (const [p, r, s] of edges) {
          const el = Math.hypot(r[0] - p[0], r[1] - p[1]);
          const n: Point2 = [(r[1] - p[1]) / el * 0.03, -(r[0] - p[0]) / el * 0.03];
          P.wall([p[0] + n[0], p[1] + n[1]], [r[0] + n[0], r[1] + n[1]], foot, eaves + 0.75, wall,
            holes(l, K, st, foot, s, el, 0, level, false).filter((_, i) => i % 2 === 0));
        }
        for (const y of [0, W - 0.3]) P.box(0, L, y, y + 0.3, eaves, eaves + 0.75, wall, m.rough);
        for (const x of [0, L - 0.3]) P.box(x, x + 0.3, 0, W, eaves, eaves + 0.75, wall, m.rough);
      }
      return;
    }
    const top = P.house(0, L, 0, W, foot, eaves, K.pitch, {
      wall, roof: barn && u(12) < 0.4 ? [0.23, 0.19, 0.13] : K.roof, over: l.closed ? 0.12 : K.over, thick: K.thick,
      courses: level === 0 ? Math.min(30, Math.max(4, Math.round(Math.min(L, W) / (K.soft ? 1.1 : 0.62)))) : level === 1 ? 4 : 1,
      hip: l.closed ? 0 : K.hip, sag: K.sag * (0.4 + u(13)), seed: l.id, ridge, soft: K.soft, frame: level < 1 && !barn ? K.frame : null,
      holes: (s, a) => holes(l, K, st, foot, s, a, 0, level, l.use === 'home-shop'), blind: undefined,
    });
    if (!barn && g.warm < 0.5) {
      const c: Vector3 = l.year < 1600 && l.wealth < 0.3 ? [0.3, 0.25, 0.2] : [0.24, 0.12, 0.08];
      const cx = ridge === 'x' ? (u(14) < 0.5 ? 0.5 : L - 0.5) : L * 0.5;
      const cy = ridge === 'x' ? W * 0.5 : W * (u(14) < 0.5 ? 0.12 : 0.88), w = l.plan === 'terrace' ? 0.65 : 0.45;
      P.box(cx - w, cx + w, cy - 0.35, cy + 0.35, eaves, top + 0.9, c, m.rough);
      if (level === 0 && l.year > 1650) for (let i = 0; i < 3; i++) {
        P.box(cx - w + 0.2 + i * (2 * w - 0.4) / 2 - 0.11, cx - w + 0.2 + i * (2 * w - 0.4) / 2 + 0.11, cy - 0.11, cy + 0.11, top + 0.9, top + 1.25, [0.32, 0.16, 0.10], m.rough);
      }
      smoke.push(P.w([cx, cy, top + 1.2]));
    }
  });
  return smoke;
}
function stack(P: Pen, x: number, y: number, z0: number, H: number, level: number): void {
  const n = level ? 6 : 14, r0 = 1.7, r1 = 1.05, c: Vector3 = [0.24, 0.12, 0.085];
  for (let i = 0; i < n; i++) {
    const a = 2 * Math.PI * i / n, b = 2 * Math.PI * (i + 1) / n;
    P.face([
      [x + r0 * Math.cos(a), y + r0 * Math.sin(a), z0], [x + r0 * Math.cos(b), y + r0 * Math.sin(b), z0],
      [x + r1 * Math.cos(b), y + r1 * Math.sin(b), H], [x + r1 * Math.cos(a), y + r1 * Math.sin(a), H],
    ], c, P.m.rough, p => p[2] > H * 0.9 ? 0.5 : 1);
  }
}
function tall(P: Pen, l: Lot, L: number, W: number, foot: number, bi: number, level: number): void {
  const u = (k: number) => rnd(l.id, k + 40), office = l.use === 'work-office', pod = l.plan === 'tower' && bi === 0;
  const n = pod ? 2 + Math.floor(2 * u(1)) : l.storeys, h = office ? 3.9 : 3.0, H = n * h + (pod ? 1.5 : 0);
  const k = 0.85 + 0.3 * u(2), kind = office ? (u(3) < 0.6 ? 0 : 1) : 2;
  if (pod && l.storeys < 6) return;
  const wall: Vector3 = kind === 0 ? [0.16 * k, 0.19 * k, 0.21 * k]
    : u(4) < 0.4 ? [0.55 * k, 0.53 * k, 0.49 * k] : u(4) < 0.7 ? [0.42 * k, 0.36 * k, 0.30 * k] : [0.36 * k, 0.37 * k, 0.38 * k];
  const tint: Vector3 = kind === 0 ? [0.03 + 0.04 * u(5), 0.05 + 0.04 * u(6), 0.065 + 0.04 * u(5)] : [0.035, 0.04, 0.045];
  const step = !pod && n > 24 && u(7) < 0.6 ? Math.floor(n * (0.55 + 0.25 * u(8))) : 1e9;
  let i0 = 0;
  const this_ = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, col: Vector3, mat: number) => P.face([a, b, c, d], col, mat);
  const floor = (f: number) => {
    if (f === step) i0 = Math.min(L, W) * 0.11;
    const z = f * h, z1 = z + h, s = kind === 0 ? 0.55 : 1.05, C: Point2[] = [[i0, i0], [L - i0, i0], [L - i0, W - i0], [i0, W - i0]];
    for (let e = 0; e < 4; e++) {
      const a = C[e]!, b = C[(e + 1) % 4]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const d: Point2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const Q = (x: number, y: number, o = 0): Vector3 => [a[0] + d[0] * x + d[1] * o, a[1] + d[1] * x - d[0] * o, y];
      const lo = f ? z : foot, g0 = z + s, bay = kind === 2 ? 3.4 : kind === 1 ? 2.6 : 1.5;
      this_(Q(0, lo), Q(len, lo), Q(len, z + s), Q(0, z + s), wall, kind === 0 ? P.m.metal : P.m.plain);
      if (level > 1 || kind === 0) {
        this_(Q(0, g0, -0.12), Q(len, g0, -0.12), Q(len, z1, -0.12), Q(0, z1, -0.12), tint, P.m.glass);
        if (level === 0) for (let x = bay; x < len - 0.5; x += bay) {
          P.face([Q(x - 0.06, z, 0.10), Q(x + 0.06, z, 0.10), Q(x + 0.06, z1, 0.10), Q(x - 0.06, z1, 0.10)], [wall[0] * 1.5, wall[1] * 1.5, wall[2] * 1.5], P.m.metal);
        }
      } else {
        const m = Math.max(1, Math.round(len / bay));
        for (let i = 0; i < m; i++) {
          const x0 = len * i / m, x1 = len * (i + 1) / m, p = kind === 2 ? 0.75 : 0.4;
          this_(Q(x0, g0), Q(x0 + p, g0), Q(x0 + p, z1), Q(x0, z1), wall, P.m.plain);
          const lit = rnd(l.id * 31 + f * 7 + e, i);
          this_(Q(x0 + p, g0, -0.2), Q(x1, g0, -0.2), Q(x1, z1, -0.2), Q(x0 + p, z1, -0.2), lit < 0.25 ? [0.30, 0.28, 0.25] : tint, lit < 0.25 ? P.m.plain : P.m.glass);
          if (kind === 2 && f > 0 && i % 2 === (l.id & 1) && e % 2 === 0 && len > 9) {
            const y = z + 0.05;
            P.face([Q(x0, y, 0), Q(x0, y, 1.2), Q(x1, y, 1.2), Q(x1, y, 0)], wall, P.m.plain);
            this_(Q(x0, y - 0.15, 1.2), Q(x1, y - 0.15, 1.2), Q(x1, y + 0.95, 1.2), Q(x0, y + 0.95, 1.2), [wall[0] * 0.9, wall[1] * 0.92, wall[2] * 0.95], P.m.plain);
          }
        }
      }
    }
    if (f === n - 1 || f === step - 1) P.face([[i0, i0, z1], [L - i0, i0, z1], [L - i0, W - i0, z1], [i0, W - i0, z1]], [0.30, 0.29, 0.28], P.m.rough);
  };
  for (let f = 0; f < n; f++) floor(f);
  const a = i0 + (L - 2 * i0) * 0.3, b = i0 + (W - 2 * i0) * 0.3;
  P.box(a, L - a, b, W - b, H - 0.1, H + (pod ? 0.2 : 3 + 3 * u(9)), [0.34, 0.34, 0.34], P.m.plain);
  if (level < 2) for (let q = 0; q < 5; q++) {
    const x = i0 + 1 + (L - 2 * i0 - 4) * u(20 + q), y = i0 + 1 + (W - 2 * i0 - 4) * u(30 + q);
    P.box(x, x + 1 + 2 * u(q), y, y + 1 + 1.5 * u(q + 3), H, H + 1 + u(q + 5), [0.45, 0.46, 0.46], P.m.metal);
  }
  if (kind === 0 && n > 34 && u(10) < 0.5) P.box(L / 2 - 0.3, L / 2 + 0.3, W / 2 - 0.3, W / 2 + 0.3, H, H + 0.22 * H, [0.5, 0.5, 0.5], P.m.metal);
  void sat;
}
function yardHouse(M: Mesh, m: Mats, l: Lot, K: Look, level: number, ground: (x: number, y: number) => number): void {
  const u = (k: number) => rnd(l.id, k + 200), f = l.front[0] ?? 0, r = l.ring;
  const a = r[f]!, b = r[(f + 1) % r.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, U: Point2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  let D = 0; for (const p of r) D = Math.max(D, (p[0] - a[0]) * -U[1] + (p[1] - a[1]) * U[0]); D = Math.min(D, 15 + 9 * u(1));
  const zs = r.map(p => ground(...p)), z = zs.reduce((p, q) => p + q, 0) / zs.length + 0.1, foot = Math.min(...zs) - z - 0.5;
  const P = new Pen(M, m, [a[0], a[1], z], U), W = K.wall, h = 3.2;
  const room = (x0: number, x1: number, y0: number, y1: number, st: number, door: boolean): void => {
    const H = st * h + 0.2 * u(x0 + y0);
    const c: Vector3 = [W[0] * (0.92 + 0.16 * u(x1 + y1)), W[1] * (0.92 + 0.16 * u(x1 + y1)), W[2] * (0.92 + 0.16 * u(x1 + y1))];
    const C: Point2[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    for (let s = 0; s < 4; s++) {
      const p = C[s]!, q = C[(s + 1) % 4]!, len = Math.hypot(q[0] - p[0], q[1] - p[1]), o: WallHole[] = [];
      if (level < 2) {
        const n = Math.floor(len / 2.6);
        for (let k = 1; k < st + 0.1; k++) for (let i = 0; i < n; i++) if (k > 1 || s === 2) if (u(s * 9 + i * 3 + k) < 0.6) {
          const cc = len * (i + 0.5) / n; o.push({ x0: cc - 0.32, x1: cc + 0.32, z0: (k - 1) * h + 1.3, z1: (k - 1) * h + 2.3, frame: K.paint });
        }
        if (door && s === 0) {
          const cc = len * (0.3 + 0.4 * u(7));
          const keep = o.filter(v => v.x1 < cc - 0.8 || v.x0 > cc + 0.8 || v.z0 > 2.4);
          o.length = 0; o.push(...keep, { x0: cc - 0.6, x1: cc + 0.6, z0: 0.05, z1: 2.2, door: true, frame: [0.13, 0.085, 0.05] });
        }
      }
      P.wall(p, q, foot, H + 0.8, c, o, m.rough, 0.22);
    }
    P.face([[x0, y0, H], [x1, y0, H], [x1, y1, H], [x0, y1, H]], [K.roof[0], K.roof[1], K.roof[2]], m.rough);
    for (const [p, q] of [[C[0]!, C[1]!], [C[1]!, C[2]!], [C[2]!, C[3]!], [C[3]!, C[0]!]] as const) {
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const n = new Pen(M, m, P.w([p[0], p[1], 0]), [(U[0] * (q[0] - p[0]) + P.n[0] * (q[1] - p[1])) / len, (U[1] * (q[0] - p[0]) + P.n[1] * (q[1] - p[1])) / len]);
      n.box(0, len, 0, 0.28, H, H + 0.8, c, m.rough);
    }
  };
  const d = Math.min(D * 0.4, 4.6), s1 = l.storeys >= 2 && u(2) < 0.75 ? 2 : 1, side = u(3) < 0.5;
  room(0, L, 0, d, l.storeys >= 3 && u(4) < 0.5 ? 3 : s1, true);
  if (D > 9) {
    if (L > 6) room(side ? 0 : L - 3.2, side ? 3.2 : L, d, D - 3.6, u(5) < 0.35 ? 2 : 1, false);
    room(0, L, D - 3.8, D, u(6) < 0.45 ? 2 : 1, false);
    const x = side ? L - 0.3 : 0; if (L > 6) P.box(x, x + 0.3, d, D - 3.8, foot, 2.7, W, m.rough);
  }
}
