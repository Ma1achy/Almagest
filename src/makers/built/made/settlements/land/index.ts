// source: cloud/settlements d2f53bc62 settlements/land.ts
import { noise, sat, smooth } from '../../../../land/terrain-processes/planet-surfaces/core.ts';
import { Solved, solved } from '../../living-places/land.ts';
import type { Climate, Material } from '../../../../life/alien/town-plans/plot.ts';
import { type Point2, Index, box, near, relax, dist } from './geo.ts';
export { noise, sat, smooth };
export interface Stream { id: string; pts: Point2[]; w: number[]; z: number[]; a: number; size: number }
const D8: [number, number][] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
export class Heap {
  k: Float64Array; v: Int32Array; n = 0; top = 0;
  constructor(c = 1 << 16) { this.k = new Float64Array(c); this.v = new Int32Array(c); }
  push(k: number, v: number): void {
    if (this.n === this.k.length) {
      const a = new Float64Array(this.n * 2), b = new Int32Array(this.n * 2);
      a.set(this.k); b.set(this.v); this.k = a; this.v = b;
    }
    let i = this.n++;
    while (i > 0) {
      const p = (i - 1) >> 1; if (this.k[p]! <= k) break;
      this.k[i] = this.k[p]!; this.v[i] = this.v[p]!; i = p;
    }
    this.k[i] = k; this.v[i] = v;
  }
  pop(): number {
    const r = this.v[0]!; this.top = this.k[0]!; const k = this.k[--this.n]!, v = this.v[this.n]!; let i = 0;
    for (;;) {
      let c = 2 * i + 1; if (c >= this.n) break;
      if (c + 1 < this.n && this.k[c + 1]! < this.k[c]!) c++;
      if (this.k[c]! >= k) break;
      this.k[i] = this.k[c]!; this.v[i] = this.v[c]!; i = c;
    }
    this.k[i] = k; this.v[i] = v; return r;
  }
}
export interface Setting { land: string; people: string; climate: Climate; tide: number; seed: number }
export const SETTINGS: Record<string, Setting> = {
  bay: { land: 'bay', people: 'wet-green-1300', seed: 7, tide: 1.6, climate: { warm: 15.5, cold: 5.5, rain: 1.1, snow: 40, wind: [21, 205], latitude: 40.4, damp: 0.78 } },
  dry: { land: 'dryvale', people: 'dry-garden', seed: 8, tide: 0.4, climate: { warm: 26, cold: 13, rain: 0.24, snow: 0, wind: [19, 60], latitude: 28, damp: 0.3 } },
  wet: { land: 'wethills', people: 'steep-rice', seed: 9, tide: 0.8, climate: { warm: 25.5, cold: 22.5, rain: 2.6, snow: 0, wind: [17, 80], latitude: -8.3, damp: 0.85 } },
};
export const WIDE = 11500, GRID_SIDE = 768, CELL_WIDTH_M = 2 * WIDE / GRID_SIDE;
export class Region {
  S: Solved; set: Setting; n = GRID_SIDE; dx = CELL_WIDTH_M;
  h = new Float32Array(GRID_SIDE * GRID_SIDE); full = new Float32Array(GRID_SIDE * GRID_SIDE);
  down = new Int32Array(GRID_SIDE * GRID_SIDE).fill(-1); acc = new Float32Array(GRID_SIDE * GRID_SIDE);
  sea = new Uint8Array(GRID_SIDE * GRID_SIDE); over = new Float32Array(GRID_SIDE * GRID_SIDE);
  slope = new Float32Array(GRID_SIDE * GRID_SIDE); gx = new Float32Array(GRID_SIDE * GRID_SIDE);
  gy = new Float32Array(GRID_SIDE * GRID_SIDE); fresh = new Float32Array(GRID_SIDE * GRID_SIDE);
  salt = new Float32Array(GRID_SIDE * GRID_SIDE); soil = new Float32Array(GRID_SIDE * GRID_SIDE);
  streams: Stream[] = []; near: Index<{ s: Stream; i: number }>;
  constructor(key: string, steep = 0.12) {
    const o = this.set = SETTINGS[key]!, S = this.S = solved(o.land), n = GRID_SIDE;
    const sq = S.p.find(p => Math.abs(p.half - WIDE) < 1)!;
    this.h.set(sq.h); const h = this.h;
    {
      const seen = new Int32Array(n * n), q: number[] = []; let mark = 0;
      for (let s = 0; s < n * n; s++) {
        if (h[s]! > 0 || seen[s]) continue;
        mark++; let edge = false; const cells: number[] = []; q.push(s); seen[s] = mark;
        while (q.length) {
          const i = q.pop()!, x = i % n, y = (i / n) | 0; cells.push(i);
          if (x === 0 || y === 0 || x === n - 1 || y === n - 1) edge = true;
          for (const [a, b] of D8) {
            const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= n || Y >= n) continue;
            const j = Y * n + X; if (h[j]! <= 0 && !seen[j]) { seen[j] = mark; q.push(j); }
          }
        }
        if (edge || cells.length > 1500) for (const i of cells) this.sea[i] = 1;
      }
    }
    const Q = new Heap(), done = new Uint8Array(n * n), order: number[] = [];
    const comes = (x: number, y: number) => {
      const m = (X0: number, Y0: number, r: number) => {
        let v = 0;
        for (let Y = Math.max(0, Y0 - r); Y <= Math.min(n - 1, Y0 + r); Y++) {
          for (let X = Math.max(0, X0 - r); X <= Math.min(n - 1, X0 + r); X++) v = Math.max(v, sq.a[Y * n + X]!);
        }
        return v;
      };
      const a = m(x, y, 10);
      if (a > 23.5) {
        const c = (n - 1) / 2, l = Math.max(Math.abs(x - c), Math.abs(y - c)), k = 1 - 45 / l;
        return m(Math.round(c + (x - c) * k), Math.round(c + (y - c) * k), 28) >= a;
      }
      return false;
    };
    for (let i = 0; i < n * n; i++) {
      const x = i % n, y = (i / n) | 0;
      if (this.sea[i] || (x === 0 || y === 0 || x === n - 1 || y === n - 1) && !comes(x, y)) {
        this.full[i] = h[i]!; done[i] = 1; Q.push(this.full[i]!, i);
      }
    }
    while (Q.n) {
      const i = Q.pop(), x = i % n, y = (i / n) | 0; order.push(i);
      for (let k = 0; k < 8; k++) {
        const X = x + D8[k]![0], Y = y + D8[k]![1]; if (X < 0 || Y < 0 || X >= n || Y >= n) continue;
        const j = Y * n + X; if (done[j]) continue;
        done[j] = 1; this.full[j] = Math.max(h[j]!, this.full[i]! + 0.002); this.down[j] = i; Q.push(this.full[j]!, j);
      }
    }
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
      const i = y * n + x; if (this.sea[i]) { this.down[i] = -1; continue; }
      let b = 0, to = this.down[i]!;
      for (let k = 0; k < 8; k++) {
        const j = i + D8[k]![1] * n + D8[k]![0], s = (this.full[i]! - this.full[j]!) / (k & 1 ? 1.4142 : 1);
        if (s > b) { b = s; to = j; }
      }
      this.down[i] = to; this.gx[i] = (h[i + 1]! - h[i - 1]!) / (2 * CELL_WIDTH_M);
      this.gy[i] = (h[i + n]! - h[i - n]!) / (2 * CELL_WIDTH_M); this.slope[i] = Math.hypot(this.gx[i]!, this.gy[i]!);
    }
    const into = new Map<number, number>(), ring: number[] = [], e = 3;
    for (let x = e; x < n - e; x++) ring.push(e * n + x);
    for (let y = e; y < n - e; y++) ring.push(y * n + n - 1 - e);
    for (let x = n - 1 - e; x >= e; x--) ring.push((n - 1 - e) * n + x);
    for (let y = n - 1 - e; y >= e; y--) ring.push(y * n + e);
    const V = ring.map(i => this.sea[i] ? 0 : 2 ** Math.min(34, sq.a[i]!) / 1e6);
    V.forEach((v, k) => {
      if (v < 1.5) return;
      for (let q = -5; q <= 5; q++) if (V[(k + q + V.length) % V.length]! > v || V[(k + q + V.length) % V.length] === v && q < 0) return;
      const i = ring[k]!, x = i % n, y = (i / n) | 0, X = Math.min(n - 9, Math.max(8, x)), Y = Math.min(n - 9, Math.max(8, y));
      let low = 1e9;
      for (let q = -5; q <= 5; q++) for (let r = -5; r <= 5; r++) low = Math.min(low, this.full[(Y + q) * n + X + r]!);
      if (low < this.full[i]! + 0.5) {
        let a = 0;
        for (let q = -11; q <= 11; q++) for (let r = -11; r <= 11; r++) {
          const u = x + r, w = y + q; if (u >= 0 && w >= 0 && u < n && w < n) a = Math.max(a, sq.a[w * n + u]!);
        }
        into.set(i, 2 ** Math.min(34, a) / 1e6);
      }
    });
    this.acc.fill(CELL_WIDTH_M * CELL_WIDTH_M / 1e6);
    const rank = Int32Array.from(order), by = rank.sort((a, b) => this.full[b]! - this.full[a]!);
    for (const i of by) {
      if (into.has(i)) this.acc[i] = Math.max(this.acc[i]!, into.get(i)!);
      const d = this.down[i]!; if (d >= 0) this.acc[d]! += this.acc[i]!;
    }
    this.trace();
    const nearF = new Heap(), nearS = new Heap(); this.fresh.fill(1e9); this.salt.fill(1e9);
    for (let i = 0; i < n * n; i++) {
      if (this.sea[i]) { this.salt[i] = 0; nearS.push(0, i); } else if (this.acc[i]! > 0.6) { this.fresh[i] = 0; nearF.push(0, i); }
    }
    this.spread(nearF, this.fresh); this.spread(nearS, this.salt);
    for (let k = by.length - 1; k >= 0; k--) {
      const i = by[k]!, d = this.down[i]!;
      this.over[i] = this.sea[i] ? 0 : this.acc[i]! > 0.6 || d < 0 ? 0 : this.over[d]! + Math.max(0, this.full[i]! - this.full[d]!);
      if (!this.sea[i] && d >= 0 && this.sea[d]) this.over[i] = h[i]!;
    }
    let low = 1e9; for (let i = 0; i < n * n; i += 97) if (!this.sea[i]) low = Math.min(low, h[i]!);
    const wet = sat(o.climate.rain / 0.9);
    for (let i = 0; i < n * n; i++) {
      if (this.sea[i]) continue;
      const x = (i % n + 0.5) * CELL_WIDTH_M - WIDE, y = (((i / n) | 0) + 0.5) * CELL_WIDTH_M - WIDE;
      const r = this.rock(x, y), lie = smooth(0.2 + steep, steep / 3, this.slope[i]!);
      const bog = smooth(0.8, 2.5, this.over[i]!) * 0.5 + 0.5;
      const high = smooth(5, 9, (o.climate.warm + o.climate.cold) / 2 - 0.0065 * (h[i]! - low) - 1.5);
      const water = Math.max(wet, smooth(5, 1, this.over[i]!) * 0.9);
      this.soil[i] = lie * bog * high * water * (0.55 + 0.3 * r.lime + 0.45 * r.clay + 0.15 * noise(x / 900, y / 900, 3, o.seed));
    }
    this.near = new Index<{ s: Stream; i: number }>(120);
    for (const s of this.streams) for (let i = 1; i < s.pts.length; i++) {
      this.near.add(box([s.pts[i - 1]!, s.pts[i]!], Math.max(60, 4 * s.w[i]!)), { s, i });
    }
  }
  private spread(q: Heap, d: Float32Array): void {
    const n = GRID_SIDE;
    while (q.n) {
      const i = q.pop(), k = q.top; if (k > d[i]! + 1e-3) continue;
      const x = i % n, y = (i / n) | 0;
      for (let a = 0; a < 8; a++) {
        const X = x + D8[a]![0], Y = y + D8[a]![1]; if (X < 0 || Y < 0 || X >= n || Y >= n) continue;
        const j = Y * n + X, v = k + (a & 1 ? 1.4142 : 1) * CELL_WIDTH_M;
        if (v < d[j]! - 1e-3) { d[j] = v; q.push(v, j); }
      }
    }
  }
  private trace(): void {
    const n = GRID_SIDE, min = 0.9, seen = new Uint8Array(n * n), heads: number[] = [], ups = new Uint8Array(n * n);
    for (let i = 0; i < n * n; i++) if (!this.sea[i] && this.acc[i]! > min && this.down[i]! >= 0) ups[this.down[i]!] = 1;
    for (let i = 0; i < n * n; i++) if (!this.sea[i] && this.acc[i]! > min && !ups[i]) heads.push(i);
    const len = (i: number) => { let l = 0; for (let j = i; j >= 0 && !this.sea[j] && l < 5000; j = this.down[j]!) l++; return l; };
    const L = new Map(heads.map(i => [i, len(i)]));
    heads.sort((a, b) => L.get(b)! - L.get(a)! || a - b);
    for (const s of heads) {
      const c: number[] = []; let j = s;
      for (; j >= 0; j = this.down[j]!) { c.push(j); if (this.sea[j] || seen[j]) break; seen[j] = 1; }
      if (c.length < 6) continue;
      const a = this.acc[c[Math.max(0, c.length - 3)]!]!;
      const raw = c.map(i => [(i % n + 0.5) * CELL_WIDTH_M - WIDE, (((i / n) | 0) + 0.5) * CELL_WIDTH_M - WIDE] as Point2);
      let p = relax(raw, 6);
      const id = `water-${this.streams.length + 1}`, w = c.map(i => 2.6 * Math.max(0.4, this.acc[i]!) ** 0.45);
      const m = p.map((q, i) => {
        const A = p[Math.max(0, i - 2)]!, B = p[Math.min(p.length - 1, i + 2)]!, l = dist(A, B) || 1;
        const flat = smooth(0.03, 0.004, Math.abs(this.full[c[Math.max(0, i - 6)]!]! - this.full[c[Math.min(c.length - 1, i + 6)]!]!) / (12 * CELL_WIDTH_M));
        const e = Math.min(1, i / 5, (p.length - 1 - i) / 5);
        const k = 1.7 * flat * e * noise(q[0] / 210, q[1] / 210, 5, this.set.seed) * Math.min(40, 9 * Math.sqrt(w[i]!));
        return [q[0] - (B[1] - A[1]) / l * k, q[1] + (B[0] - A[0]) / l * k] as Point2;
      });
      p = relax(m, 2);
      const z = c.map(i => this.full[i]!); for (let i = 1; i < z.length; i++) z[i] = Math.min(z[i]!, z[i - 1]!);
      const zz = z.map((_, i) => {
        let t = 0, k = 0; for (let q = Math.max(0, i - 4); q <= Math.min(z.length - 1, i + 4); q++) { t += z[q]!; k++; } return t / k;
      });
      for (let i = 0; i < zz.length; i++) zz[i] = Math.max(0.0, zz[i]! - 0.5 - 0.25 * Math.sqrt(w[i]!));
      this.streams.push({ id, pts: p, w, z: zz, a, size: a > 40 ? 2 : a > 6 ? 1 : 0 });
    }
  }
  cell(x: number, y: number): number {
    const i = Math.min(GRID_SIDE - 1, Math.max(0, Math.floor((x + WIDE) / CELL_WIDTH_M)));
    const j = Math.min(GRID_SIDE - 1, Math.max(0, Math.floor((y + WIDE) / CELL_WIDTH_M)));
    return j * GRID_SIDE + i;
  }
  at(i: number): Point2 { return [(i % GRID_SIDE + 0.5) * CELL_WIDTH_M - WIDE, (((i / GRID_SIDE) | 0) + 0.5) * CELL_WIDTH_M - WIDE]; }
  get(a: Float32Array, x: number, y: number): number {
    const u = Math.min(GRID_SIDE - 1.001, Math.max(0, (x + WIDE) / CELL_WIDTH_M - 0.5));
    const v = Math.min(GRID_SIDE - 1.001, Math.max(0, (y + WIDE) / CELL_WIDTH_M - 0.5));
    const i = u | 0, j = v | 0, p = u - i, q = v - j, o = j * GRID_SIDE + i;
    return (a[o]! * (1 - p) + a[o + 1]! * p) * (1 - q) + (a[o + GRID_SIDE]! * (1 - p) + a[o + GRID_SIDE + 1]! * p) * q;
  }
  rock(x: number, y: number): { clay: number; lime: number; hard: number } {
    const s = this.set.seed, i = this.cell(x, y);
    const a = noise(x / 5200, y / 5200, 1, s + 11) + 0.4 * noise(x / 1900, y / 1900, 2, s + 12);
    const t = this.slope[i]!, hard = smooth(0.5, 1.0, 0.45 * a + 2.2 * t + this.h[i]! / 420);
    const lime = (1 - hard) * smooth(-0.35, 0.35, a);
    return { clay: 1 - hard - lime, lime, hard };
  }
  stream(x: number, y: number): { d: number; w: number; z: number; s: Stream; i: number; t: number } | null {
    let b: { d: number; w: number; z: number; s: Stream; i: number; t: number } | null = null;
    for (const { s, i } of this.near.at(x, y)) {
      const [q, t] = near(s.pts[i - 1]!, s.pts[i]!, x, y), d = Math.sqrt(q), w = s.w[i - 1]! + (s.w[i]! - s.w[i - 1]!) * t;
      if (!b || d - w / 2 < b.d - b.w / 2) b = { d, w, z: s.z[i - 1]! + (s.z[i]! - s.z[i - 1]!) * t, s, i, t };
    }
    return b;
  }
  high(x: number, y: number, fp = 1): number {
    let z = this.S.get('h', x, y);
    const s = fp < 60 && this.near ? this.stream(x, y) : null;
    if (s) {
      const e = s.d - s.w / 2, bed = s.z - Math.min(2.5, 0.25 + 0.12 * s.w), flat = Math.max(18, 2.5 * s.w);
      const bank = s.z + 0.45 + 0.05 * Math.sqrt(s.w), floor = bank + 0.012 * Math.max(0, e);
      z = z + (floor - z) * smooth(flat * 1.6, flat * 0.2, e) * smooth(9, 1, Math.abs(z - floor) - 2);
      if (e < 1.2) z = Math.min(z, bed + (bank - bed) * smooth(-0.28 * s.w - 0.3, 1.2, e));
    }
    return z;
  }
  grad(x: number, y: number, e = 8): Point2 {
    return [(this.high(x + e, y) - this.high(x - e, y)) / (2 * e), (this.high(x, y + e) - this.high(x, y - e)) / (2 * e)];
  }
  open(x: number, y: number): number {
    let s = 0;
    for (let k = 0; k < 16; k++) {
      const a = k * Math.PI / 8; let r = 60;
      for (; r < 8000; r *= 1.12) {
        const X = x + r * Math.cos(a), Y = y + r * Math.sin(a);
        if (Math.abs(X) > WIDE || Math.abs(Y) > WIDE) { r = 8000; break; }
        if (r > 250 && !this.sea[this.cell(X, Y)]) break;
      }
      s += Math.min(8000, r) / 16000;
    }
    return s;
  }
  materials(x: number, y: number): Material[] {
    const o: Material[] = [];
    const find = (f: (p: Point2) => boolean): number => {
      for (let r = 0; r < 12000; r += 300) for (let k = 0; k < Math.max(1, r / 200); k++) {
        const a = k * 2.4, X = x + r * Math.cos(a), Y = y + r * Math.sin(a);
        if (Math.abs(X) < WIDE && Math.abs(Y) < WIDE && !this.sea[this.cell(X, Y)] && f([X, Y])) return r / 1000;
      }
      return 40;
    };
    const add = (id: string, base: number, per: number, f: (p: Point2) => boolean) => {
      const d = find(f); if (d < 40) o.push({ id, from: d, cost: base + per * d });
    };
    add('stone-lime', 2, 0.18, p => this.rock(...p).lime > 0.6 && this.get(this.slope, ...p) > 0.08);
    add('stone-hard', 2.4, 0.18, p => this.rock(...p).hard > 0.6);
    add('clay-mud', 1, 0.3, p => this.rock(...p).clay > 0.5);
    add('clay-brick', 2.2, 0.12, p => this.rock(...p).clay > 0.6);
    add('thatch-reed', 0.8, 0.1, p => this.get(this.over, ...p) < 1.2 && this.get(this.slope, ...p) < 0.02);
    o.push({ id: 'thatch-straw', from: 0, cost: 0.5 }, { id: 'timber', from: 2, cost: 1.4 });
    add('slate', 1.6, 0.12, p => this.rock(...p).hard > 0.8 && this.get(this.slope, ...p) > 0.25);
    return o;
  }
}
