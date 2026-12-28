// source: cloud/settlements d2f53bc62 settlements/geo.ts
import type { Point2 } from '../../../../life/alien/town-plans/plot.ts';
export { type Point2, area } from '../../../../life/alien/town-plans/plot.ts';
import { area } from '../../../../life/alien/town-plans/plot.ts';
export type Box = [number, number, number, number];
export const dist = (a: Point2, b: Point2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lerp = (a: Point2, b: Point2, t: number): Point2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const box = (p: Point2[], m = 0): Box => {
  let a = 1e18, b = 1e18, c = -1e18, d = -1e18;
  for (const q of p) { if (q[0] < a) a = q[0]; if (q[0] > c) c = q[0]; if (q[1] < b) b = q[1]; if (q[1] > d) d = q[1]; }
  return [a - m, b - m, c + m, d + m];
};
export const length = (l: Point2[]): number => { let s = 0; for (let i = 1; i < l.length; i++) s += dist(l[i - 1]!, l[i]!); return s; };
export function centre(r: Point2[]): Point2 {
  let x = 0, y = 0, s = 0; const o = r[0]!;
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!, b = r[(i + 1) % r.length]!, k = (a[0] - o[0]) * (b[1] - o[1]) - (b[0] - o[0]) * (a[1] - o[1]);
    s += k; x += (a[0] + b[0] - 2 * o[0]) * k; y += (a[1] + b[1] - 2 * o[1]) * k;
  }
  return Math.abs(s) < 1e-9 ? o : [o[0] + x / (3 * s), o[1] + y / (3 * s)];
}
export function inside(r: Point2[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i]!, b = r[j]!;
    if (a[1] > y !== b[1] > y && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
export function near(a: Point2, b: Point2, x: number, y: number): [number, number] {
  const u = b[0] - a[0], v = b[1] - a[1], l = u * u + v * v;
  const t = l > 0 ? Math.min(1, Math.max(0, ((x - a[0]) * u + (y - a[1]) * v) / l)) : 0;
  const p = a[0] + u * t - x, q = a[1] + v * t - y;
  return [p * p + q * q, t];
}
export function toLine(l: Point2[], x: number, y: number): { d: number; s: number; i: number; side: number } {
  let o = { d: 1e18, s: 0, i: 0, side: 1 }, run = 0;
  for (let i = 1; i < l.length; i++) {
    const a = l[i - 1]!, b = l[i]!, [d, t] = near(a, b, x, y), L = dist(a, b);
    if (d < o.d) o = { d, s: run + t * L, i: i - 1, side: Math.sign((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) || 1 };
    run += L;
  }
  o.d = Math.sqrt(o.d); return o;
}
export function along(l: Point2[], s: number): { p: Point2; d: Point2 } {
  for (let i = 1; i < l.length; i++) {
    const a = l[i - 1]!, b = l[i]!, L = dist(a, b);
    if (s <= L || i === l.length - 1) {
      const k = L || 1;
      return { p: lerp(a, b, Math.min(1, Math.max(0, s / k))), d: [(b[0] - a[0]) / k, (b[1] - a[1]) / k] };
    }
    s -= L;
  }
  return { p: l[0]!, d: [1, 0] };
}
export function resample(l: Point2[], step: number): Point2[] {
  const L = length(l), n = Math.max(1, Math.round(L / step)), o: Point2[] = [l[0]!];
  let i = 1, run = 0;
  for (let k = 1; k < n; k++) {
    const s = L * k / n;
    while (i < l.length - 1 && run + dist(l[i - 1]!, l[i]!) < s) { run += dist(l[i - 1]!, l[i]!); i++; }
    o.push(lerp(l[i - 1]!, l[i]!, (s - run) / (dist(l[i - 1]!, l[i]!) || 1)));
  }
  o.push(l[l.length - 1]!); return o;
}
export function relax(l: Point2[], times: number, k = 0.5): Point2[] {
  let a = l;
  for (let t = 0; t < times; t++) {
    a = a.map((p, i) => i === 0 || i === a.length - 1 ? p
      : [p[0] + k * ((a[i - 1]![0] + a[i + 1]![0]) / 2 - p[0]), p[1] + k * ((a[i - 1]![1] + a[i + 1]![1]) / 2 - p[1])]);
  }
  return a;
}
export function beside(l: Point2[], d: number): Point2[] {
  return l.map((p, i) => {
    const a = l[Math.max(0, i - 1)]!, b = l[Math.min(l.length - 1, i + 1)]!, L = dist(a, b) || 1;
    return [p[0] - (b[1] - a[1]) / L * d, p[1] + (b[0] - a[0]) / L * d];
  });
}
export class Index<T> {
  private m = new Map<number, number[]>(); items: { box: Box; it: T }[] = []; cell: number;
  private seen = new Int32Array(1024); private tick = 0;
  constructor(cell: number) { this.cell = cell; }
  private key(i: number, j: number): number { return (i + 32768) * 65536 + j + 32768; }
  add(b: Box, it: T): void {
    const n = this.items.push({ box: b, it }) - 1, c = this.cell;
    for (let i = Math.floor(b[0] / c); i <= Math.floor(b[2] / c); i++) for (let j = Math.floor(b[1] / c); j <= Math.floor(b[3] / c); j++) {
      const k = this.key(i, j), a = this.m.get(k); if (a) a.push(n); else this.m.set(k, [n]);
    }
  }
  find(b: Box): T[] {
    if (this.seen.length < this.items.length) { this.seen = new Int32Array(this.items.length * 2); this.tick = 0; }
    const t = ++this.tick, o: T[] = [], c = this.cell;
    for (let i = Math.floor(b[0] / c); i <= Math.floor(b[2] / c); i++) for (let j = Math.floor(b[1] / c); j <= Math.floor(b[3] / c); j++) {
      for (const n of this.m.get(this.key(i, j)) ?? []) {
        if (this.seen[n] === t) continue; this.seen[n] = t;
        const q = this.items[n]!.box;
        if (q[0] <= b[2] && q[2] >= b[0] && q[1] <= b[3] && q[3] >= b[1]) o.push(this.items[n]!.it);
      }
    }
    return o;
  }
  at(x: number, y: number): T[] { return this.find([x, y, x, y]); }
}
export function faces(lines: Point2[][], snap = 0.2): Point2[][] {
  const seg: [Point2, Point2][] = [];
  for (const l of lines) for (let i = 1; i < l.length; i++) if (dist(l[i - 1]!, l[i]!) > 1e-6) seg.push([l[i - 1]!, l[i]!]);
  const ix = new Index<number>(Math.max(20, seg.reduce((s, q) => s + dist(q[0], q[1]), 0) / Math.max(1, seg.length) * 1.5));
  seg.forEach((s, i) => ix.add(box(s, snap), i));
  const cuts: number[][] = seg.map(() => [0, 1]);
  seg.forEach(([a, b], i) => {
    const u = b[0] - a[0], v = b[1] - a[1], L = Math.hypot(u, v);
    for (const j of ix.find(box([a, b], snap))) {
      if (j === i) continue; const [c, d] = seg[j]!;
      for (const p of [c, d]) { const [q, t] = near(a, b, p[0], p[1]); if (q < snap * snap && t > 0 && t < 1) cuts[i]!.push(t); }
      if (j < i) continue;
      const w = d[0] - c[0], z = d[1] - c[1], k = u * z - v * w; if (Math.abs(k) < 1e-9 * L) continue;
      const t = ((c[0] - a[0]) * z - (c[1] - a[1]) * w) / k, s = ((c[0] - a[0]) * v - (c[1] - a[1]) * u) / k;
      if (t > 0 && t < 1 && s > 0 && s < 1) { cuts[i]!.push(t); cuts[j]!.push(s); }
    }
  });
  const P: Point2[] = [], at = new Map<string, number[]>();
  const id = (p: Point2): number => {
    const i = Math.floor(p[0] / snap), j = Math.floor(p[1] / snap);
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) {
      for (const k of at.get(`${i + a},${j + b}`) ?? []) if (dist(P[k]!, p) < snap) return k;
    }
    const n = P.push(p) - 1, k = `${i},${j}`, q = at.get(k); if (q) q.push(n); else at.set(k, [n]); return n;
  };
  const N: Set<number>[] = [], link = (a: number, b: number) => { (N[a] ??= new Set()).add(b); (N[b] ??= new Set()).add(a); };
  seg.forEach(([a, b], i) => {
    const c = cuts[i]!.sort((x, y) => x - y); let p = id(a);
    for (let k = 1; k < c.length; k++) { const q = id(lerp(a, b, c[k]!)); if (q !== p) link(p, q); p = q; }
  });
  const loose = N.map((s, i) => s && s.size === 1 ? i : -1).filter(i => i >= 0);
  while (loose.length) {
    const i = loose.pop()!; if (N[i]!.size !== 1) continue;
    const j = [...N[i]!][0]!; N[i]!.clear(); N[j]!.delete(i); if (N[j]!.size === 1) loose.push(j);
  }
  const order = N.map((s, i) => s
    ? [...s].sort((a, b) => Math.atan2(P[a]![1] - P[i]![1], P[a]![0] - P[i]![0]) - Math.atan2(P[b]![1] - P[i]![1], P[b]![0] - P[i]![0]))
    : []);
  const used = new Set<number>(), out: Point2[][] = [], K = P.length;
  order.forEach((l, i) => {
    for (const j of l) {
      if (used.has(i * K + j)) continue;
      const r: Point2[] = []; let a = i, b = j;
      for (let g = 0; g < 200000; g++) {
        used.add(a * K + b); r.push(P[a]!);
        const o = order[b]!, k = (o.indexOf(a) - 1 + o.length) % o.length, c = o[k]!;
        a = b; b = c; if (a === i && b === j) break;
      }
      if (area(r) > snap * snap) out.push(tidy(r));
    }
  });
  return out;
}
function tidy(r: Point2[]): Point2[] {
  const o: Point2[] = [];
  for (const p of r) { if (o.length > 1 && dist(o[o.length - 2]!, p) < 1e-9) o.pop(); else o.push(p); }
  return o;
}
export function frame(r: Point2[]): { c: Point2; d: Point2; a: number; b: number } {
  let best = { c: r[0]!, d: [1, 0] as Point2, a: 0, b: 0 }, m = 1e30;
  for (let k = 0; k < 24; k++) {
    const t = Math.PI / 2 * k / 24, c = Math.cos(t), s = Math.sin(t);
    let u0 = 1e18, u1 = -1e18, v0 = 1e18, v1 = -1e18;
    for (const p of r) {
      const u = p[0] * c + p[1] * s, v = p[1] * c - p[0] * s;
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    const S = (u1 - u0) * (v1 - v0);
    if (S < m) {
      m = S; const U = (u0 + u1) / 2, V = (v0 + v1) / 2, o: Point2 = [U * c - V * s, U * s + V * c];
      best = u1 - u0 > v1 - v0 ? { c: o, d: [c, s], a: (u1 - u0) / 2, b: (v1 - v0) / 2 } : { c: o, d: [-s, c], a: (v1 - v0) / 2, b: (u1 - u0) / 2 };
    }
  }
  return best;
}
export function cut(
  r: Point2[], p: Point2, d: Point2, bend?: (t: number, L: number) => number,
): { a: Point2[]; b: Point2[]; line: Point2[] } | null {
  const side = (q: Point2) => (q[1] - p[1]) * d[0] - (q[0] - p[0]) * d[1], X: { i: number; q: Point2; s: number }[] = [];
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!, b = r[(i + 1) % r.length]!, u = side(a), v = side(b);
    if (u > 0 !== v > 0) { const q = lerp(a, b, u / (u - v)); X.push({ i, q, s: (q[0] - p[0]) * d[0] + (q[1] - p[1]) * d[1] }); }
  }
  if (X.length < 2) return null;
  X.sort((a, b) => a.s - b.s);
  let k = -1;
  for (let i = 0; i + 1 < X.length; i += 2) {
    if (k < 0 || (X[i]!.s <= 0 && X[i + 1]!.s >= 0) || (X[k]!.s > 0 || X[k + 1]!.s < 0) && X[i + 1]!.s - X[i]!.s > X[k + 1]!.s - X[k]!.s) {
      k = i; if (X[i]!.s <= 0 && X[i + 1]!.s >= 0) break;
    }
  }
  const A = X[k]!, B = X[k + 1]!, L = B.s - A.s; if (L < 0.5) return null;
  const n = bend ? Math.max(2, Math.min(24, Math.round(L / 12))) : 1, line: Point2[] = [A.q];
  for (let j = 1; j < n; j++) {
    const t = j / n, o = bend!(t, L); line.push([A.q[0] + d[0] * L * t - d[1] * o, A.q[1] + d[1] * L * t + d[0] * o]);
  }
  line.push(B.q);
  const walk = (from: number, to: number) => {
    const o: Point2[] = []; for (let i = (from + 1) % r.length; ; i = (i + 1) % r.length) { o.push(r[i]!); if (i === to) break; } return o;
  };
  const one = [...line, ...walk(B.i, A.i)], two = [...line.slice().reverse(), ...walk(A.i, B.i)];
  const c = (x: Point2[]) => x.filter((q, i) => dist(q, x[(i + x.length - 1) % x.length]!) > 0.02);
  const a = c(one), b = c(two);
  if (area(a) < 1 || area(b) < 1 || Math.abs(area(a) + area(b) - area(r)) > 0.02 * area(r) + 1) return bend ? cut(r, p, d) : null;
  return { a, b, line };
}
export function keepLeft(r: Point2[], p: Point2, d: Point2): Point2[] {
  const o: Point2[] = [], f = (q: Point2) => (q[1] - p[1]) * d[0] - (q[0] - p[0]) * d[1];
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!, b = r[(i + 1) % r.length]!, u = f(a), v = f(b);
    if (u >= 0) o.push(a); if (u >= 0 !== v >= 0) o.push(lerp(a, b, u / (u - v)));
  }
  return o;
}
export function overlap(a: Point2[], b: Point2[], slack = 0): boolean {
  for (const [r, q] of [[a, b], [b, a]] as const) for (let i = 0; i < r.length; i++) {
    const p = r[i]!, s = r[(i + 1) % r.length]!, L = dist(p, s); if (L < 1e-6) continue;
    const nx = (s[1] - p[1]) / L, ny = -(s[0] - p[0]) / L; let m = 1e18;
    for (const t of q) m = Math.min(m, (t[0] - p[0]) * nx + (t[1] - p[1]) * ny);
    if (m > -slack) return false;
  }
  return true;
}
export function inset(r: Point2[], m: number | ((edge: number) => number)): Point2[] {
  let o = r;
  for (let i = 0; i < r.length && o.length > 2; i++) {
    const a = r[i]!, b = r[(i + 1) % r.length]!, L = dist(a, b); if (L < 1e-6) continue;
    const k = typeof m === 'number' ? m : m(i), d: Point2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    o = keepLeft(o, [a[0] - d[1] * k, a[1] + d[0] * k], d);
  }
  return o;
}
