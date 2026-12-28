// source: cloud/architecture 3d05d7467 buildings/craft.ts
import { type Face, type Hands, type Vector3, Rand, TAU, add, mix, scale, sub, unit } from './solid.ts';
import { MATTER } from './matter.ts';
export type PlanPoint = [number, number];
export type Rule = 'star' | 'step' | 'key' | 'scroll' | 'leaf' | 'diamond' | 'lattice' | 'chevron' | 'disc' | 'cusp' | 'twill' | 'tooth';
export interface Motif { rule: Rule; fold: number; bend: number; n: number }
export type Craft = 'carve' | 'lay' | 'tile' | 'weave' | 'cast' | 'paint' | 'pierce' | 'mould';
export interface Work { craft: Craft; motif: Motif; cell: number; of: string[]; depth?: number }
const near = (a: PlanPoint, b: PlanPoint) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;
const meet = (a: PlanPoint, u: PlanPoint, b: PlanPoint, v: PlanPoint): PlanPoint | null => {
  const d = u[0] * v[1] - u[1] * v[0]; if (Math.abs(d) < 1e-9) return null;
  const t = ((b[0] - a[0]) * v[1] - (b[1] - a[1]) * v[0]) / d;
  return [a[0] + u[0] * t, a[1] + u[1] * t];
};
export function contact(poly: PlanPoint[], angle: number): { star: PlanPoint[] } {
  const n = poly.length, m: { p: PlanPoint; a: PlanPoint; b: PlanPoint }[] = [];
  for (let i = 0; i < n; i++) {
    const p = poly[i]!, q = poly[(i + 1) % n]!, l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const t: PlanPoint = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], N: PlanPoint = [-t[1], t[0]];
    const c = Math.cos(angle), s = Math.sin(angle);
    m.push({ p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], a: [t[0] * c + N[0] * s, t[1] * c + N[1] * s], b: [-t[0] * c + N[0] * s, -t[1] * c + N[1] * s] });
  }
  const star: PlanPoint[] = [];
  for (let i = 0; i < n; i++) {
    const A = m[i]!, B = m[(i + 1) % n]!; star.push(A.p);
    const x = meet(A.p, A.a, B.p, B.b); if (x) star.push(x);
  }
  return { star };
}
export interface Drawn { lines: PlanPoint[][]; fills: { p: PlanPoint[]; k: number }[] }
export function draw(m: Motif, i = 0, j = 0): Drawn {
  const L: PlanPoint[][] = [], F: Drawn['fills'] = [], c: PlanPoint = [0.5, 0.5];
  const ring = (n: number, r: number, a0 = 0, o: PlanPoint = c): PlanPoint[] =>
    Array.from({ length: n }, (_, q) => { const a = a0 + TAU * q / n; return [o[0] + r * Math.cos(a), o[1] + r * Math.sin(a)] as PlanPoint; });
  if (m.rule === 'star') {
    if (m.fold === 8 || m.fold === 16) {
      const k = 1 - Math.SQRT1_2;
      const oct: PlanPoint[] = [[k, 0], [1 - k, 0], [1, k], [1, 1 - k], [1 - k, 1], [k, 1], [0, 1 - k], [0, k]];
      const s = contact(oct, mix(0.7, 1.25, m.bend)).star;
      const sq: PlanPoint[] = [[k, 0], [0, k], [-k, 0], [0, -k]], t = contact(sq, mix(0.7, 1.25, m.bend)).star;
      F.push({ p: s, k: 1 }, { p: t, k: 2 });
      for (let q = 0; q < 8; q++) {
        const a = s[2 * q]!, b = s[2 * q + 1]!, d = s[(2 * q + 2) % 16]!; void a; void d;
        F.push({ p: [b, oct[(q + 1) % 8]!, s[(2 * q + 2) % 16]!], k: 3 + (q & 1) });
      }
      L.push([...s, s[0]!], [...t, t[0]!]);
      const r2 = ring(8, 0.16, TAU / 16); F.push({ p: r2, k: 2 }); L.push([...r2, r2[0]!]);
    } else {
      const n = m.fold === 6 || m.fold === 12 ? 6 : 4;
      const P: PlanPoint[] = n === 4 ? [[0, 0], [1, 0], [1, 1], [0, 1]] : ring(6, 0.5, 0);
      const s = contact(P, mix(0.55, 1.3, m.bend)).star;
      F.push({ p: s, k: 1 }); L.push([...s, s[0]!]);
      if (n === 6) L.push([[0, 0.5], [0, 0]], [[1, 0.5], [1, 0]]);
    }
  } else if (m.rule === 'step') {
    const n = Math.max(2, m.n), st: PlanPoint[] = [];
    for (let q = 0; q <= n; q++) {
      const x = 0.5 * q / n, y = 0.5 - 0.5 * q / n;
      st.push([0.5 + x, 0.5 + y]); if (q < n) st.push([0.5 + x, 0.5 + y - 0.5 / n]);
    }
    const mirror = (f: (p: PlanPoint) => PlanPoint, rev: boolean) => { const o = st.map(f); return rev ? o.reverse() : o; };
    const all: PlanPoint[] = [
      ...st, ...mirror(p => [p[0], 1 - p[1]], true), ...mirror(p => [1 - p[0], 1 - p[1]], false), ...mirror(p => [1 - p[0], p[1]], true),
    ];
    F.push({ p: all, k: 1 }, { p: all.map(p => [0.5 + (p[0] - 0.5) * 0.5, 0.5 + (p[1] - 0.5) * 0.5] as PlanPoint), k: 2 });
    L.push(all);
  } else if (m.rule === 'key') {
    const u = 1 / 7, W = (x: number, y: number): PlanPoint => [x * u, y * u];
    L.push([W(0, 1), W(6, 1), W(6, 6), W(2, 6), W(2, 3), W(4, 3), W(4, 4.5)], [W(6, 1), W(7, 1)]);
  } else if (m.rule === 'scroll') {
    const s = i % 2 ? -1 : 1, stem: PlanPoint[] = [];
    for (let q = 0; q <= 12; q++) stem.push([q / 12, 0.5 + s * 0.28 * Math.sin(Math.PI * q / 12)]);
    L.push(stem);
    const v: PlanPoint[] = [], o: PlanPoint = [0.52, 0.5 - s * 0.10];
    for (let q = 0; q <= 20; q++) {
      const a = -s * (0.6 + q * 0.42), r = 0.27 * (1 - q / 24);
      v.push([o[0] + r * Math.cos(a), o[1] + r * Math.sin(a) * 1.05]);
    }
    L.push(v); F.push({ p: ring(6, 0.075, 0, o), k: 2 });
    for (const [x, y] of [[0.2, 0.86], [0.82, 0.84]] as const) {
      F.push({ p: [[x, 0.5 + s * (y - 0.62)], [x + 0.10, 0.5 + s * (y - 0.45)], [x + 0.02, 0.5 + s * (y - 0.36)], [x - 0.08, 0.5 + s * (y - 0.48)]], k: 1 });
    }
  } else if (m.rule === 'leaf') {
    const n = Math.max(3, m.fold | 1);
    for (let q = 0; q < n; q++) {
      const a = Math.PI * (0.10 + 0.80 * q / (n - 1)), l = 0.86 * (1 - 0.35 * Math.abs(q / (n - 1) - 0.5) * 2);
      const w = 0.09 + 0.05 * m.bend, d: PlanPoint = [Math.cos(a) * 0.55, Math.sin(a)], N: PlanPoint = [-d[1], d[0]], B: PlanPoint = [0.5, 0.06];
      F.push({
        p: [
          B, [B[0] + d[0] * l * 0.6 + N[0] * w, B[1] + d[1] * l * 0.6 + N[1] * w],
          [B[0] + d[0] * l, B[1] + d[1] * l], [B[0] + d[0] * l * 0.6 - N[0] * w, B[1] + d[1] * l * 0.6 - N[1] * w],
        ],
        k: 1 + (q & 1),
      });
    }
    L.push([[0, 0.05], [1, 0.05]]);
  } else if (m.rule === 'diamond') {
    F.push({ p: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]], k: 1 }, { p: [[0.5, 0.28], [0.72, 0.5], [0.5, 0.72], [0.28, 0.5]], k: 2 });
    L.push([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5], [0.5, 0]]);
  } else if (m.rule === 'lattice') {
    const n = Math.max(1, m.fold), h = Math.max(0, m.n);
    for (let q = 0; q < n; q++) L.push([[(q + 0.5) / n, 0], [(q + 0.5) / n, 1]]);
    for (let q = 0; q < h; q++) L.push([[0, (q + 0.5) / h], [1, (q + 0.5) / h]]);
    if (m.bend > 0.5) L.push([[0.25, 0.25], [0.75, 0.25], [0.75, 0.75], [0.25, 0.75], [0.25, 0.25]]);
  } else if (m.rule === 'chevron') {
    F.push({ p: [[0, 0], [0.5, 0.5], [1, 0], [1, 0.45], [0.5, 0.95], [0, 0.45]], k: 1 });
    L.push([[0, 0], [0.5, 0.5], [1, 0]], [[0, 0.5], [0.5, 1], [1, 0.5]]);
  } else if (m.rule === 'disc') {
    const r = 0.42; L.push([...ring(18, r), ring(18, r)[0]!]);
    const n = Math.max(3, m.fold);
    for (let q = 0; q < n; q++) {
      const a = TAU * q / n, b = TAU * (q + 0.5) / n, e = TAU * (q - 0.5) / n;
      F.push({
        p: [c, [0.5 + 0.22 * Math.cos(e), 0.5 + 0.22 * Math.sin(e)], [0.5 + 0.36 * Math.cos(a), 0.5 + 0.36 * Math.sin(a)], [0.5 + 0.22 * Math.cos(b), 0.5 + 0.22 * Math.sin(b)]],
        k: 1,
      });
    }
  } else if (m.rule === 'cusp') {
    const n = Math.max(2, m.n), P: PlanPoint[] = [];
    for (let q = 0; q <= n * 5; q++) {
      const t = q / (n * 5), a = Math.PI * (1 - t), r = 0.5 - 0.07 * (1 - Math.abs(Math.sin(Math.PI * n * t)));
      P.push([0.5 + r * Math.cos(a), r * Math.sin(a) * 1.7]);
    }
    L.push(P); F.push({ p: [[0, 1], ...P.filter(p => p[1] >= 0), [1, 1]], k: 1 });
  } else if (m.rule === 'tooth') {
    const n = Math.max(1, m.n);
    for (let q = 0; q < n; q++) F.push({ p: [[(q + 0.2) / n, 0], [(q + 0.8) / n, 0], [(q + 0.8) / n, 1], [(q + 0.2) / n, 1]], k: 1 });
  } else {
    const n = Math.max(4, m.n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (((x + y) % 4 + 4) % 4 < 2) {
      F.push({ p: [[x / n, y / n], [(x + 1) / n, y / n], [(x + 1) / n, (y + 1) / n], [x / n, (y + 1) / n]], k: 1 });
    }
  }
  void j; return { lines: L, fills: F };
}
const inside = (p: PlanPoint[], x: number, y: number): boolean => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i]!, b = p[j]!;
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};
const frac = (x: number) => x - Math.floor(x);
const memo = new Map<string, Drawn>();
const cellOf = (m: Motif, i: number): Drawn => {
  const k = JSON.stringify(m) + (i & 1); let d = memo.get(k);
  if (!d) { d = draw(m, i & 1); memo.set(k, d); }
  return d;
};
export function field(m: Motif, x: number, y: number): number {
  const i = Math.floor(x), u = frac(x), v = frac(y); let k = 0;
  for (const f of cellOf(m, i).fills) {
    if (inside(f.p, u, v) || (m.rule === 'star' && m.fold === 8 && (inside(f.p, u - 1, v) || inside(f.p, u, v - 1) || inside(f.p, u - 1, v - 1)))) k = f.k;
  }
  return k;
}
export function laid(w: Work, col: (Vector3 | null)[], out: number): (u: number, v: number) => { tone?: Vector3; out: number } | null {
  return (u, v) => {
    const k = field(w.motif, u / w.cell, v / w.cell); if (!k) return null;
    const c = col[(k - 1) % Math.max(1, col.length)]; return { tone: c ?? undefined, out };
  };
}
export function work(
  H: Hands, f: Face, w: Work, u0: number, u1: number, v0: number, v1: number,
  o: { d?: number; back?: boolean; thick?: number; rows?: number } = {},
): void {
  const W = u1 - u0, D = v1 - v0; if (W < 0.05 || D < 0.03) return;
  const mid = f.at((u0 + u1) / 2, (v0 + v1) / 2, 0), px = H.px(mid);
  const ny = o.rows ?? Math.max(1, Math.round(D / w.cell)), ch = D / ny;
  const nx = Math.max(1, Math.round(W / ch * (ny === 1 && w.motif.rule === 'tooth' ? 1 : 1))), cw = W / nx;
  const d = o.d ?? 0, m = w.motif, r = H.r, fig = w.of[1] ?? w.of[0]!, ground = w.of[0]!, dep = w.depth ?? 0.02;
  const P = (x: number, y: number, z: number): Vector3 => f.at(u0 + x * cw, v0 + y * ch, d + z);
  const N = unit(sub(f.at((u0 + u1) / 2, (v0 + v1) / 2, 1), mid)), clip = (x: number, a: number) => Math.max(0, Math.min(a, x));
  const poly = (p: PlanPoint[], z: number, name: string, tone?: Vector3) => {
    const mat = H.mat(name), q = p.map(a => [clip(a[0], nx), clip(a[1], ny)] as PlanPoint);
    const cx = q.reduce((s, a) => s + a[0], 0) / q.length, cy = q.reduce((s, a) => s + a[1], 0) / q.length;
    const t = tone ?? [1, 1, 1] as Vector3, i0 = H.vert(P(cx, cy, z), N, cx * cw, cy * ch, t);
    for (const a of q) H.vert(P(a[0], a[1], z), N, a[0] * cw, a[1] * ch, t);
    for (let i = 0; i < q.length; i++) {
      const j = (i + 1) % q.length, A = q[i]!, B = q[j]!;
      if ((A[0] - cx) * (B[1] - cy) - (A[1] - cy) * (B[0] - cx) >= 0) H.M.tri(i0, i0 + 1 + i, i0 + 1 + j, mat);
      else H.M.tri(i0, i0 + 1 + j, i0 + 1 + i, mat);
    }
  };
  const jit = (): Vector3 => { const t = 1 + (r.u() - 0.5) * 0.24; return [t, t, t]; }, far = px > ch * 0.30;
  if (o.back !== false && w.craft !== 'pierce' && w.craft !== 'cast') {
    H.quad(P(0, 0, 0.002), P(nx, 0, 0.002), P(nx, ny, 0.002), P(0, ny, 0.002), H.mat(w.craft === 'tile' && !far ? 'mortar-dark' : ground));
  }
  if (far && w.craft !== 'pierce' && w.craft !== 'cast') {
    H.quad(P(0, ny * 0.12, 0.006), P(nx, ny * 0.12, 0.006), P(nx, ny * 0.88, 0.006), P(0, ny * 0.88, 0.006), H.mat(fig), [0.8, 0.8, 0.8]);
    return;
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = cellOf(m, i), T = (p: PlanPoint): PlanPoint => [p[0] + i, p[1] + j];
    if (w.craft === 'tile' || w.craft === 'paint') {
      if (w.craft === 'tile' && !far) {
        const g = 0.012, t = jit();
        H.quad(P(i + g, j + g, 0.004), P(i + 1 - g, j + g, 0.004), P(i + 1 - g, j + 1 - g, 0.004), P(i + g, j + 1 - g, 0.004), H.mat(ground), t);
      }
      for (const q of c.fills) {
        poly(q.p.map(T), w.craft === 'tile' ? 0.006 : 0.004, w.of[1 + (q.k - 1) % Math.max(1, w.of.length - 1)]!, w.craft === 'tile' ? jit() : undefined);
      }
      if (w.craft === 'tile' || !c.fills.length) strokes(c, T, Math.max(0.006, ch * 0.045), 0.010, c.fills.length ? ground : fig, false);
      continue;
    }
    if (w.craft === 'weave') {
      const n = Math.max(6, Math.round(ch / 0.05));
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const over = field(m, (x + 0.5) / n + i, (y + 0.5) / n + j) > 0, g = 0.06 / n;
        const a: PlanPoint = [i + x / n + (over ? g : 0), j + y / n + (over ? 0 : g)];
        const b: PlanPoint = [i + (x + 1) / n - (over ? g : 0), j + (y + 1) / n - (over ? 0 : g)];
        poly([a, [b[0], a[1]], b, [a[0], b[1]]], over ? 0.010 : 0.005, over ? fig : ground, jit());
      }
      continue;
    }
    if (w.craft === 'lay') {
      const n = Math.max(2, Math.round(cw / 0.12)), k = Math.max(2, Math.round(ch / 0.075));
      for (let y = 0; y < k; y++) for (let x = 0; x < n; x++) {
        const q = field(m, (x + 0.5) / n + i, (y + 0.5) / k + j); if (!q) continue;
        const a = P(i + (x + 0.5) / n, j + (y + 0.5) / k, dep / 2);
        H.block(a, [cw / n / 2 - 0.004, dep / 2 + 0.004, ch / k / 2 - 0.004], w.of[1 + (q - 1) % Math.max(1, w.of.length - 1)]!, {
          x: unit(sub(P(i + 1, j, 0), P(i, j, 0))), z: unit(sub(P(i, j + 1, 0), P(i, j, 0))), bevel: 0.003,
        });
      }
      continue;
    }
    if (w.craft === 'carve' || w.craft === 'mould') for (const q of c.fills) {
      const p = q.p.map(T), cx = p.reduce((s, a) => s + a[0], 0) / p.length, cy = p.reduce((s, a) => s + a[1], 0) / p.length;
      const z = dep * (q.k === 2 ? 1.1 : 0.8), mat = H.mat(fig), t = jit();
      for (let a = 0; a < p.length; a++) {
        const A = p[a]!, B = p[(a + 1) % p.length]!, s = 0.72, I = (v: PlanPoint): PlanPoint => [mix(cx, v[0], s), mix(cy, v[1], s)];
        const ccw = (A[0] - cx) * (B[1] - cy) - (A[1] - cy) * (B[0] - cx) >= 0, [X, Y] = ccw ? [A, B] : [B, A];
        H.quad(P(X[0], X[1], 0), P(Y[0], Y[1], 0), P(I(Y)[0], I(Y)[1], z), P(I(X)[0], I(X)[1], z), mat, t);
        const o0 = H.vert(P(cx, cy, z * 1.15), N, 0, 0, t), b = H.vert(P(I(X)[0], I(X)[1], z), N, 0, 0, t);
        H.vert(P(I(Y)[0], I(Y)[1], z), N, 0, 0, t); H.M.tri(o0, b, b + 1, mat);
      }
    }
    strokes(c, T, w.craft === 'cast' ? Math.max(0.012, ch * 0.05) : w.craft === 'pierce' ? ch * mix(0.10, 0.16, m.bend) : ch * 0.07, dep, fig, w.craft === 'cast');
  }
  function strokes(c: Drawn, T: (p: PlanPoint) => PlanPoint, wd: number, h: number, name: string, round: boolean): void {
    const t = o.thick ?? h;
    for (const l of c.lines) for (let q = 0; q + 1 < l.length; q++) {
      const a = T(l[q]!), b = T(l[q + 1]!); if (near(a, b)) continue;
      const A: PlanPoint = [clip(a[0], nx), clip(a[1], ny)], B: PlanPoint = [clip(b[0], nx), clip(b[1], ny)];
      if (near(A, B)) continue;
      const z = h - t / 2;
      if (px > wd * 1.5) {
        const dx = (B[0] - A[0]) * cw, dy = (B[1] - A[1]) * ch, le = Math.hypot(dx, dy);
        const nxx = -dy / le * wd / 2 / cw, nyy = dx / le * wd / 2 / ch;
        H.quad(P(A[0] - nxx, A[1] - nyy, h), P(B[0] - nxx, B[1] - nyy, h), P(B[0] + nxx, B[1] + nyy, h), P(A[0] + nxx, A[1] + nyy, h), H.mat(name));
      } else H.beam(P(A[0], A[1], z), P(B[0], B[1], z), wd, t, name, { up: N, cap: false, round });
    }
  }
}
export const PROFILES: Record<string, PlanPoint[]> = {
  square: [[0, 0], [0.3, 0], [0.3, 1], [0, 1]],
  cove: [[0.04, 0], [0.06, 0.25], [0.14, 0.5], [0.34, 0.75], [0.62, 0.86], [0.62, 1], [0, 1]],
  ogee: [[0.05, 0], [0.10, 0.10], [0.22, 0.16], [0.24, 0.30], [0.36, 0.42], [0.55, 0.52], [0.58, 0.62], [0.74, 0.74], [0.80, 0.90], [0.80, 1], [0, 1.02]],
  steps: [[0.12, 0], [0.12, 0.25], [0.28, 0.25], [0.28, 0.5], [0.46, 0.5], [0.46, 0.75], [0.62, 0.75], [0.62, 1], [0, 1]],
  roll: [[0, 0], [0.22, 0.08], [0.34, 0.3], [0.38, 0.5], [0.34, 0.7], [0.22, 0.92], [0, 1]],
  slab: [[0, 0], [0.9, 0.1], [1.0, 0.4], [0, 1]],
};
export function run(
  H: Hands, f: Face, v: number, h: number, profile: string, name: string,
  o: { u0?: number; u1?: number; ends?: boolean; out?: number } = {},
): void {
  const p = PROFILES[profile] ?? PROFILES.square!, k = o.out ?? 1, u0 = o.u0 ?? 0, u1 = o.u1 ?? f.long;
  const m = H.mat(name), n = Math.max(1, Math.ceil((u1 - u0) / 1.6)), turn = o.ends ?? true;
  for (let i = 0; i + 1 < p.length; i++) {
    const [a, b] = p[i]!, [c, e] = p[i + 1]!, A = a * h * k, C = c * h * k;
    for (let q = 0; q < n; q++) {
      const x0 = mix(u0 - (turn ? A : 0), u1 + (turn ? A : 0), q / n), x1 = mix(u0 - (turn ? A : 0), u1 + (turn ? A : 0), (q + 1) / n);
      const y0 = mix(u0 - (turn ? C : 0), u1 + (turn ? C : 0), q / n), y1 = mix(u0 - (turn ? C : 0), u1 + (turn ? C : 0), (q + 1) / n);
      H.quad(f.at(x0, v + b * h, A), f.at(x1, v + b * h, A), f.at(y1, v + e * h, C), f.at(y0, v + e * h, C), m);
    }
  }
}
export const plainWork = (craft: Craft, rule: Rule, cell: number, of: string[], k: Partial<Motif> = {}, depth?: number): Work => ({
  craft, motif: { rule, fold: 8, bend: 0.5, n: 3, ...k }, cell, of, depth,
});
void MATTER; void add; void scale; void Rand;
