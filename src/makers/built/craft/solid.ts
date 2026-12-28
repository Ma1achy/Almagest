// source: cloud/space-stations 1352827d9 space-builders/src/mesh.rs (metres)
import { randF32 } from '../../../core/random/rng';
import type { Made } from '../../shared/records/things';
import type { Vector3 } from '../../../core/physics/matter/types';
import { packNormal } from '../../../core/math/normal';
import type { Stuff } from './stuff';

export const TAU = 2 * Math.PI;
export const add = (a: Vector3, b: Vector3, k = 1): Vector3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const sub = (a: Vector3, b: Vector3): Vector3 => add(a, b, -1);
export const times = (a: Vector3, k: number): Vector3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vector3, b: Vector3): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const long = (a: Vector3) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: Vector3): Vector3 => times(a, 1 / Math.max(long(a), 1e-300));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const between = (a: Vector3, b: Vector3, t: number): Vector3 => add(times(a, 1 - t), b, t);
export const round = (a: number): Vector3 => [Math.cos(a), Math.sin(a), 0];
const beside = (n: Vector3): Vector3 => { const s = n[2] >= 0 ? 1 : -1, a = -1 / (s + n[2]); return [1 + s * n[0] * n[0] * a, s * n[0] * n[1] * a, -s * n[0]]; };

export interface Frame3 { x: Vector3; y: Vector3; z: Vector3; p: Vector3 }
export const HERE: Frame3 = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], p: [0, 0, 0] };
export const frameAt = (p: Vector3): Frame3 => ({ ...HERE, p });
export const way = (t: Frame3, q: Vector3): Vector3 => add(add(times(t.x, q[0]), t.y, q[1]), t.z, q[2]);
export const transformPoint = (t: Frame3, q: Vector3): Vector3 => add(way(t, q), t.p);
export function face(p: Vector3, z: Vector3, x: Vector3): Frame3 {
  const c = unit(z); let a = add(x, c, -dot(x, c));
  if (long(a) < 1e-9) a = beside(c);
  a = unit(a);
  return { x: a, y: cross(c, a), z: c, p };
}
export const joined = (t: Frame3, o: Frame3): Frame3 => ({ x: way(t, o.x), y: way(t, o.y), z: way(t, o.z), p: transformPoint(t, o.p) });
export const moved = (t: Frame3, q: Vector3): Frame3 => ({ ...t, p: transformPoint(t, q) });
export function spun(axis: Vector3, a: number): Frame3 {
  const u = unit(axis), s = Math.sin(a), c = Math.cos(a), f = (p: Vector3) => add(add(times(p, c), cross(u, p), s), u, dot(u, p) * (1 - c));
  return { x: f([1, 0, 0]), y: f([0, 1, 0]), z: f([0, 0, 1]), p: [0, 0, 0] };
}

export class Chance {
  private n = 0;
  constructor(private readonly seed: number, private readonly part: number) {}
  u(): number { return randF32(this.seed, 7100 + this.part, this.n++, 0); }
  r(a: number, b: number): number { return a + (b - a) * this.u(); }
  g(): number { const a = Math.max(this.u(), 1e-12), b = this.u(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(TAU * b); }
  i(n: number): number { return Math.min(Math.floor(this.u() * n), n - 1); }
}

export type Profile = readonly (readonly [r: number, z: number])[];
export function needed(p: Profile, off: number): Profile {
  const keep = new Set([0, p.length - 1]), todo: [number, number][] = [[0, p.length - 1]];
  while (todo.length) {
    const [i, j] = todo.pop()!, a = p[i]!, b = p[j]!, dr = b[0] - a[0], dz = b[1] - a[1], l = dr * dr + dz * dz;
    let far = 0, which = -1;
    for (let k = i + 1; k < j; k++) {
      const q = p[k]!, u = l > 0 ? Math.min(Math.max(((q[0] - a[0]) * dr + (q[1] - a[1]) * dz) / l, 0), 1) : 0, d = Math.hypot(q[0] - a[0] - u * dr, q[1] - a[1] - u * dz);
      if (d > far) { far = d; which = k; }
    }
    if (which >= 0 && far > off) { keep.add(which); todo.push([i, which], [which, j]); }
  }
  return p.filter((_, i) => keep.has(i));
}

export const CORNER_WORDS = 6;
// source: craft.wgsl SHEET_M = 64
const SHEET_M = 64;

export class Solid {
  private readonly places: number[] = [];
  private readonly words: number[] = [];
  private readonly index: number[] = [];
  private count = 0;
  own = 0.5;
  constructor(readonly off: number) {}
  get triangles(): number { return this.index.length / 3; }

  private corner(p: Vector3, n: Vector3, k: Stuff, u: number, v: number): number {
    const q = (x: number) => Math.round(Math.min(Math.max(x / SHEET_M, 0), 1) * 65535);
    this.places.push(p[0], p[1], p[2]); this.words.push(packNormal(unit(n)), k | Math.round(this.own * 255) << 16, (q(v) << 16 | q(u)) >>> 0);
    return this.count++;
  }
  tri(a: Vector3, b: Vector3, c: Vector3, k: Stuff): void {
    const g = cross(sub(b, a), sub(c, a));
    if (long(g) < 1e-14) return;
    this.index.push(this.corner(a, g, k, 0, 0), this.corner(b, g, k, long(sub(b, a)), 0), this.corner(c, g, k, 0, long(sub(c, a))));
  }
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, k: Stuff): void {
    const x = unit(sub(b, a)), n = unit(cross(x, sub(d, a))), y = cross(n, x), uv = (p: Vector3): [number, number] => { const q = sub(p, a); return [dot(q, x), dot(q, y)]; };
    this.quadn([a, b, c, d], [n, n, n, n], [uv(a), uv(b), uv(c), uv(d)], k);
  }
  quadn(p: readonly [Vector3, Vector3, Vector3, Vector3], n: readonly [Vector3, Vector3, Vector3, Vector3], uv: readonly (readonly [number, number])[], k: Stuff): void {
    const some = (i: number, j: number) => long(cross(sub(p[i]!, p[0]), sub(p[j]!, p[0]))) > 1e-14, one = some(1, 2), two = some(2, 3);
    if (!one && !two) return;
    const c = p.map((q, i) => this.corner(q, n[i]!, k, uv[i]![0], uv[i]![1])) as [number, number, number, number];
    if (one) this.index.push(c[0], c[1], c[2]);
    if (two) this.index.push(c[0], c[2], c[3]);
  }

  block(t: Frame3, size: Vector3, bevel: number, k: Stuff): void {
    const s = [...size].sort((a, b) => a - b);
    if (s[1]! < this.off) return;
    const h = times(size, 0.5);
    const b = bevel > this.off ? Math.min(bevel, 0.9 * s[0]! / 2) : 0;
    const e = (i: number, x: number): Vector3 => [i === 0 ? x : 0, i === 1 ? x : 0, i === 2 ? x : 0];
    const sum = (...v: Vector3[]) => transformPoint(t, v.reduce((a, c) => add(a, c)));
    for (const [ax, u, w] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]] as const) for (const sg of [-1, 1]) {
      const c = e(ax, sg * h[ax]), hu = h[u] - b, hw = h[w] - b, q = [sum(c, e(u, -hu), e(w, -hw)), sum(c, e(u, hu), e(w, -hw)), sum(c, e(u, hu), e(w, hw)), sum(c, e(u, -hu), e(w, hw))] as const;
      if (sg > 0) this.quad(q[0], q[1], q[2], q[3], k); else this.quad(q[3], q[2], q[1], q[0], k);
      if (b > 0) for (const su of [-1, 1]) {
        const a0 = add(e(ax, sg * h[ax]), e(u, su * hu));
        const a1 = add(e(ax, sg * (h[ax] - b)), e(u, su * h[u]));
        const r = [sum(a0, e(w, -hw)), sum(a0, e(w, hw)), sum(a1, e(w, hw)), sum(a1, e(w, -hw))] as const;
        if (sg * su > 0) this.quad(r[3], r[2], r[1], r[0], k); else this.quad(r[0], r[1], r[2], r[3], k);
      }
    }
    if (b > 0) for (let i = 0; i < 8; i++) {
      const [x, y, z] = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1];
      const g = (p: number, q: number, r: number) => transformPoint(t, [x * (h[0] - p), y * (h[1] - q), z * (h[2] - r)]);
      const [a, c, d] = [g(0, b, b), g(b, 0, b), g(b, b, 0)];
      if (x * y * z > 0) this.tri(a, c, d, k); else this.tri(a, d, c, k);
    }
  }
  slab(t: Frame3, size: Vector3, k: Stuff): void { this.block(t, size, 0, k); }
  beam(a: Vector3, b: Vector3, wide: number, high: number, up: Vector3, k: Stuff): void {
    const d = sub(b, a);
    if (Math.max(wide, high) >= this.off && long(d) > 1e-9) this.slab(face(between(a, b, 0.5), d, cross(up, d)), [wide, high, long(d)], k);
  }
  tube(a: Vector3, b: Vector3, r: number, sides: number, k: Stuff): void { this.cone(a, b, r, r, sides, false, k); }
  rod(a: Vector3, b: Vector3, r: number, sides: number, k: Stuff): void { this.cone(a, b, r, r, sides, true, k); }
  cone(a: Vector3, b: Vector3, ra: number, rb: number, sides: number, ends: boolean, k: Stuff, always = false): void {
    const d = sub(b, a), l = long(d);
    if (l < 1e-9 || !always && 2 * Math.max(ra, rb) < this.off) return;
    this.turned(face(a, d, beside(unit(d))), [...ends ? [[0, 0] as const] : [], [ra, 0], [rb, l], ...ends ? [[0, l] as const] : []], sides, 0, TAU, 0.6, k);
  }
  sides(r: number, most: number): number { return r <= this.off ? 3 : Math.min(most, Math.max(3, Math.ceil(Math.PI / Math.acos(1 - this.off / r)))); }
  turned(t: Frame3, profile: Profile, sides: number, a0: number, a1: number, softRad: number, k: Stuff): void {
    const p = this.off > 0 ? needed(profile, this.off) : profile;
    const n = p.length;
    const big = Math.max(...p.map(q => q[0]));
    const part = (a1 - a0) / TAU;
    if (n < 2) return;
    const seg = this.off > 0 ? Math.min(sides, Math.max(1, Math.ceil(this.sides(big, Math.ceil(sides / part)) * part))) : sides;
    const hold = Math.cos(softRad);
    const own = Array.from({ length: n - 1 }, (_, i): [number, number] => {
      const dr = p[i + 1]![0] - p[i]![0];
      const dz = p[i + 1]![1] - p[i]![1];
      const l = Math.max(Math.hypot(dr, dz), 1e-12);
      return [dz / l, -dr / l];
    });
    const met = (i: number, j: number): [number, number] => {
      const a = own[i]!, o = own[j === i ? i - 1 : i + 1];
      if (!o || a[0] * o[0] + a[1] * o[1] <= hold) return a;
      const l = Math.max(Math.hypot(a[0] + o[0], a[1] + o[1]), 1e-9); return [(a[0] + o[0]) / l, (a[1] + o[1]) / l];
    };
    const run = [0]; for (let i = 0; i < n - 1; i++) run.push(run[i]! + Math.hypot(p[i + 1]![0] - p[i]![0], p[i + 1]![1] - p[i]![1]));
    const ends = own.map((_, i) => [met(i, i), met(i, i + 1)] as const);
    for (let s = 0; s < seg; s++) {
      const x = a0 + (a1 - a0) * s / seg;
      const y = a0 + (a1 - a0) * (s + 1) / seg;
      const cx = round(x);
      const cy = round(y);
      const g = (c: Vector3, r: readonly [number, number]) => transformPoint(t, [r[0] * c[0], r[0] * c[1], r[1]]);
      const h = (c: Vector3, m: readonly [number, number]) => way(t, [m[0] * c[0], m[0] * c[1], m[1]]);
      for (let i = 0; i < n - 1; i++) {
        const a = p[i]!;
        const b = p[i + 1]!;
        const [m0, m1] = ends[i]!;
        this.quadn(
          [g(cx, a), g(cy, a), g(cy, b), g(cx, b)],
          [h(cx, m0), h(cy, m0), h(cy, m1), h(cx, m1)],
          [[(x - a0) * big, run[i]!], [(y - a0) * big, run[i]!], [(y - a0) * big, run[i + 1]!], [(x - a0) * big, run[i + 1]!]],
          k
        );
      }
    }
  }
  ball(p: Vector3, r: number, sides: number, k: Stuff): void {
    if (2 * r < this.off) return;
    const n = sides >> 1;
    this.turned(frameAt(p), Array.from({ length: n + 1 }, (_, i) => [r * Math.sin(Math.PI * i / n), -r * Math.cos(Math.PI * i / n)] as const), sides, 0, TAU, 1, k);
  }
  ring(t: Frame3, big: number, r: number, sides: number, across: number, k: Stuff): void {
    if (2 * r < this.off) return;
    this.turned(t, Array.from({ length: across + 1 }, (_, i) => [big + r * Math.cos(TAU * i / across), r * Math.sin(TAU * i / across)] as const), sides, 0, TAU, 1.5, k);
  }
  sweep(p: readonly Vector3[], r: number, sides: number, k: Stuff): void {
    if (2 * r < this.off) return;
    for (let i = 0; i + 1 < p.length; i++) { this.tube(p[i]!, p[i + 1]!, r, sides, k); if (i && r > 0.02) this.ball(p[i]!, r, Math.max(sides, 4), k); }
  }
  truss(a: Vector3, b: Vector3, wide: number, bays: number, r: number, up: Vector3, k: Stuff): void {
    const d = sub(b, a);
    const t = face(a, d, cross(up, d));
    const l = long(d);
    const h = wide / 2;
    const c = [[-h, -h], [h, -h], [h, h], [-h, h]] as const;
    const corner = (i: number, z: number) => transformPoint(t, [c[i % 4]![0], c[i % 4]![1], z]);
    const sides = r * 40 > wide ? 8 : 6;
    if (4 * r < this.off) { if (wide > this.off / 2) this.slab(face(between(a, b, 0.5), d, cross(up, d)), [0.45 * wide, 0.45 * wide, l], k); return; }
    const bar = (p: Vector3, q: Vector3, r: number, ends: boolean) => this.cone(p, q, r, r, sides, ends, k, true);
    for (let i = 0; i < 4; i++) bar(corner(i, 0), corner(i, l), r, true);
    for (let j = 0; j <= bays; j++) {
      const z = l * j / bays, y = l * (j + 1) / bays;
      for (let i = 0; i < 4; i++) { bar(corner(i, z), corner(i + 1, z), 0.75 * r, false); this.block({ ...t, p: corner(i, z) }, [3.2 * r, 3.2 * r, 4 * r], 0.5 * r, k); }
      if (j < bays) for (let i = 0; i < 4; i++) if ((i + j) % 2 === 0) bar(corner(i, z), corner(i + 1, y), 0.6 * r, false); else bar(corner(i + 1, z), corner(i, y), 0.6 * r, false);
    }
  }

  made(): Made {
    const f = new Float32Array(this.count * CORNER_WORDS), w = new Uint32Array(f.buffer);
    let size = 1024; while (size < 2 * this.count) size *= 2;
    const seen = new Int32Array(size).fill(-1), to = new Uint32Array(this.count);
    let n = 0;
    for (let i = 0; i < this.count; i++) {
      const o = n * CORNER_WORDS;
      for (let k = 0; k < 3; k++) { f[o + k] = this.places[3 * i + k]!; w[o + 3 + k] = this.words[3 * i + k]!; }
      let h = 2166136261;
      for (let k = 0; k < CORNER_WORDS; k++) { h = Math.imul(h ^ w[o + k]!, 16777619); h ^= h >>> 15; }
      let s = (h >>> 0) & (size - 1), found = -1;
      for (; seen[s]! >= 0; s = (s + 1) & (size - 1)) {
        const q = seen[s]! * CORNER_WORDS;
        let k = 0;
        while (k < CORNER_WORDS && w[q + k] === w[o + k]) k++;
        if (k === CORNER_WORDS) { found = seen[s]!; break; }
      }
      if (found < 0) { seen[s] = n; found = n++; }
      to[i] = found;
    }
    return { index: Uint32Array.from(this.index, i => to[i]!), words: w.slice(0, n * CORNER_WORDS) };
  }
}
