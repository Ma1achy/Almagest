// source: cloud/settlements d2f53bc62 settlements/ways.ts
import { MOVERS, type Mover } from '../../../../life/alien/town-plans/people.ts';
import { CELL_WIDTH_M, Heap, GRID_SIDE, type Region, noise, sat, smooth, type Stream } from './index.ts';
import { type Point2, Index, box, dist, length, near, relax, resample } from './geo.ts';
import type { Work } from '../../../../life/alien/town-plans/plot.ts';
export type Kind = 'path' | 'lane' | 'road' | 'street' | 'motorway' | 'rail' | 'canal';
export interface Way {
  id: string; kind: Kind; mover: Mover; pts: Point2[]; z: number[];
  use: number[]; width: number; year: number; from: string; to: string; why: string; gone?: number;
}
const STEPS: [number, number][] = [
  [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1],
  [2, 1], [1, 2], [-1, 2], [-2, 1], [-2, -1], [-1, -2], [1, -2], [2, -1],
];
export interface Ask { mover: Mover; span: number; sea?: number; dig?: number; lock?: number; avoid?: Float32Array; worn?: number }
export class Net {
  R: Region; ways: Way[] = []; works: Work[] = [];
  at = new Int32Array(GRID_SIDE * GRID_SIDE); pi = new Int32Array(GRID_SIDE * GRID_SIDE);
  private own = new Map<string, [Int32Array, Int32Array]>();
  private soft = new Map<number, Float32Array>();
  private water: Float32Array;
  ix = new Index<{ w: Way; i: number }>(60); rev = 0; hit = -1;
  constructor(R: Region) {
    this.R = R; this.water = new Float32Array(GRID_SIDE * GRID_SIDE);
    for (const s of R.streams) for (let i = 1; i < s.pts.length; i++) {
      const a = s.pts[i - 1]!, b = s.pts[i]!;
      for (let t = 0; t <= 1; t += 0.2) {
        const c = R.cell(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
        this.water[c] = Math.max(this.water[c]!, s.w[i]!);
      }
    }
  }
  on(mover: Mover): [Int32Array, Int32Array] {
    const k = mover === 'train' || mover === 'barge' || mover === 'lorry' ? mover : '';
    if (!k) return [this.at, this.pi];
    let a = this.own.get(k);
    if (!a) { a = [new Int32Array(GRID_SIDE * GRID_SIDE), new Int32Array(GRID_SIDE * GRID_SIDE)]; this.own.set(k, a); }
    return a;
  }
  ground(r: number): Float32Array {
    let g = this.soft.get(r); if (g) return g;
    g = Float32Array.from(this.R.h); const k = Math.round(r / CELL_WIDTH_M);
    if (k > 0) for (let pass = 0; pass < 2; pass++) for (const dx of [1, 0]) {
      const o = new Float32Array(GRID_SIDE * GRID_SIDE);
      for (let a = 0; a < GRID_SIDE; a++) {
        let s = 0, c = 0;
        const id = (b: number) => dx ? a * GRID_SIDE + b : b * GRID_SIDE + a;
        for (let b = -k; b < GRID_SIDE; b++) {
          if (b + k < GRID_SIDE) { s += g![id(b + k)]!; c++; }
          if (b - k - 1 >= 0) { s -= g![id(b - k - 1)]!; c--; }
          if (b >= 0) o[id(b)] = s / c;
        }
      }
      g = o;
    }
    this.soft.set(r, g); return g;
  }
  private price(o: Ask): { step: (i: number, j: number, L: number) => number; least: number } {
    const R = this.R, m = MOVERS[o.mover], g = this.ground(o.dig ?? 0);
    const own = o.mover === 'train' || o.mover === 'barge' || o.mover === 'lorry';
    const at = this.on(o.mover)[0], worn = o.worn ?? 0.4, lock = o.lock ?? 0;
    const base = new Float32Array(GRID_SIDE * GRID_SIDE), toll = new Float32Array(GRID_SIDE * GRID_SIDE);
    const W = this.water, k = 0.55 / (m.grade * m.grade || 1), hard = m.hard;
    const bore = o.mover === 'train' ? 6 : o.mover === 'lorry' ? 8 : 0;
    for (let j = 0; j < GRID_SIDE * GRID_SIDE; j++) {
      let c = 1, t = 0;
      if (R.sea[j]) { base[j] = o.sea ? o.sea * (R.h[j]! < -25 ? 4 : 1) : Infinity; continue; }
      if (lock) {
        c = 1 + 25 * R.slope[j]! * R.slope[j]!; if (W[j]! > 9) t = 30;
      } else {
        if (own) c += Math.min(5, 0.10 * Math.abs(g[j]! - R.h[j]!));
        else { if (R.over[j]! < 1.6 && R.slope[j]! < 0.03) c = 1.7; c *= 1 + 1.4 * Math.max(0, R.slope[j]! - 0.15); }
        if (W[j]! && !(at[j] && !own)) t = o.span * W[j]! + (W[j]! < 12 ? 20 : 60);
      }
      if (o.avoid) c *= 1 + o.avoid[j]!;
      base[j] = c; toll[j] = t;
    }
    return {
      least: Math.min(1, worn),
      step: (i, j, L) => {
        const d = Math.abs(g[j]! - g[i]!), s = d / L;
        let c = lock ? L * base[j]! + lock * d : L * base[j]! * (1 + s * s * k) + (s > hard ? L * 25 * (1 + (s - hard) / hard) : 0);
        if (bore && c > bore * L) c = bore * L;
        if (at[j] && at[i]) c *= worn;
        return c + toll[j]!;
      },
    };
  }
  spread(from: number[], o: Ask, max = 1e9, until?: Uint8Array): { d: Float32Array; by: Int32Array } {
    const { step } = this.price(o), d = new Float32Array(GRID_SIDE * GRID_SIDE).fill(1e18);
    const by = new Int32Array(GRID_SIDE * GRID_SIDE).fill(-1), q = new Heap();
    from.forEach((f, k) => { d[f] = 0; by[f] = k; q.push(0, f); });
    while (q.n) {
      const i = q.pop(), k = q.top;
      if (k > d[i]! + 1e-2) continue; if (k > max) break;
      if (until?.[i]) { this.hit = i; break; }
      const x = i % GRID_SIDE, y = (i / GRID_SIDE) | 0;
      for (let a = 0; a < 8; a++) {
        const X = x + STEPS[a]![0], Y = y + STEPS[a]![1];
        if (X < 0 || Y < 0 || X >= GRID_SIDE || Y >= GRID_SIDE) continue;
        const j = Y * GRID_SIDE + X, v = k + step(i, j, (a > 3 ? 1.41421 : 1) * CELL_WIDTH_M);
        if (v < d[j]! - 1e-2) { d[j] = v; by[j] = by[i]!; q.push(v, j); }
      }
    }
    return { d, by };
  }
  route(a: number, to: number, o: Ask): { cells: number[]; cost: number } | null {
    const { step, least } = this.price(o), d = new Float32Array(GRID_SIDE * GRID_SIDE).fill(1e18);
    const up = new Int32Array(GRID_SIDE * GRID_SIDE).fill(-1), q = new Heap();
    const tx = to % GRID_SIDE, ty = (to / GRID_SIDE) | 0;
    const h = (x: number, y: number) => Math.hypot(x - tx, y - ty) * CELL_WIDTH_M * least;
    d[a] = 0; q.push(h(a % GRID_SIDE, (a / GRID_SIDE) | 0), a);
    while (q.n) {
      const i = q.pop(), k = q.top; if (i === to) break;
      const x = i % GRID_SIDE, y = (i / GRID_SIDE) | 0; if (k - h(x, y) > d[i]! + 0.05) continue;
      for (let s = 0; s < 16; s++) {
        const [u, v] = STEPS[s]!, X = x + u, Y = y + v;
        if (X < 1 || Y < 1 || X >= GRID_SIDE - 1 || Y >= GRID_SIDE - 1) continue;
        const j = Y * GRID_SIDE + X;
        let c: number;
        if (s < 8) c = step(i, j, (s > 3 ? 1.41421 : 1) * CELL_WIDTH_M);
        else {
          const m = Math.abs(u) === 2 ? y * GRID_SIDE + x + u / 2 : (y + v / 2) * GRID_SIDE + x;
          c = step(i, m, 1.118 * CELL_WIDTH_M) + step(m, j, 1.118 * CELL_WIDTH_M);
        }
        const w = d[i]! + c;
        if (w < d[j]! - 0.01 && w < 1e17) { d[j] = w; up[j] = i; q.push(w + h(X, Y), j); }
      }
    }
    if (d[to]! > 1e17) return null;
    const cells: number[] = []; for (let i = to; i >= 0; i = up[i]!) cells.push(i);
    return { cells: cells.reverse(), cost: d[to]! };
  }
  lay(a: number, b: number, o: Ask, w: { kind: Kind; year: number; width: number; from: string; to: string; why: string; use?: number }): Way[] {
    const r = this.route(a, b, o); if (!r) return [];
    const rail = w.kind === 'rail' || w.kind === 'canal' || w.kind === 'motorway';
    const [at, pi] = this.on(o.mover), use = w.use ?? 1, out: Way[] = []; let run: number[] = [];
    const flush = (end: boolean) => {
      const c = run; run = []; if (c.length < 2) return;
      if (c.length < 5 && at[c[0]!] && at[c[c.length - 1]!]) {
        const A = this.ways[at[c[0]!]! - 1]!, B = this.ways[at[c[c.length - 1]!]! - 1]!;
        if (A === B) return;
      }
      const head = at[c[0]!]!, tail = at[c[c.length - 1]!]!; void end;
      let p = c.map(i => this.R.at(i));
      if (head) p[0] = this.ways[head - 1]!.pts[pi[c[0]!]!]!;
      if (tail) p[p.length - 1] = this.ways[tail - 1]!.pts[pi[c[c.length - 1]!]!]!;
      const id = `${w.kind}-${this.ways.length + 1}`;
      p = relax(p, rail ? 26 : 5, 0.6);
      if (rail) p = eased(p, o.mover === 'train' ? 330 : o.mover === 'lorry' ? 420 : 60);
      if (!rail && w.kind !== 'motorway') p = p.map((q, i) => {
        const e = Math.min(1, i / 3, (p.length - 1 - i) / 3), s = this.R.set.seed;
        return [q[0] + e * 5 * noise(q[0] / 70, q[1] / 70, 1, s + 40), q[1] + e * 5 * noise(q[0] / 70, q[1] / 70, 9, s + 41)] as Point2;
      });
      this.add({ id, kind: w.kind, mover: o.mover, pts: p, z: [], use: p.map(() => use), width: w.width, year: w.year, from: w.from, to: w.to, why: w.why }, c, out);
    };
    for (const c of r.cells) {
      if (at[c]) {
        const way = this.ways[at[c]! - 1]!;
        way.use[pi[c]!] = (way.use[pi[c]!] ?? 0) + use;
        if (run.length === 1 && at[run[0]!]) {
          const b = run[0]!, v = this.ways[at[b]! - 1]!;
          if (dist(v.pts[pi[b]!]!, way.pts[pi[c]!]!) > 90 && v !== way) { run.push(c); flush(true); }
        } else if (run.length) { run.push(c); flush(true); }
        run = [c];
      } else run.push(c);
    }
    flush(true); return out;
  }
  add(w: Way, cells: number[] | null, out?: Way[]): Way {
    const n = this.ways.push(w), [at, pi] = this.on(w.mover); w.z = this.level(w);
    if (cells) cells.forEach((c, i) => { if (!at[c]) { at[c] = n; pi[c] = i; } });
    else w.pts.forEach((p, i) => { const c = this.R.cell(p[0], p[1]); if (!at[c]) { at[c] = n; pi[c] = i; } });
    for (let i = 1; i < w.pts.length; i++) {
      this.ix.add(box([w.pts[i - 1]!, w.pts[i]!], w.width / 2 + (w.kind === 'rail' || w.kind === 'canal' || w.kind === 'motorway' ? 34 : 12)), { w, i });
    }
    out?.push(w); this.rev++; return w;
  }
  level(w: Way): number[] {
    const m = MOVERS[w.mover], R = this.R;
    const g = w.pts.map(p => {
      const s = R.stream(p[0], p[1]); let z = R.high(p[0], p[1], 20);
      if (R.sea[R.cell(p[0], p[1])]) z = Math.max(z, 6);
      if (s && s.d < s.w / 2 + 3) z = Math.max(z, s.z + 1.6 + 0.06 * s.w);
      return z;
    });
    const hard = w.kind === 'path' ? 0.5 : w.mover === 'train' || w.kind === 'motorway' ? m.grade * 1.15 : m.hard * 0.9;
    const L = w.pts.map((p, i) => i ? dist(p, w.pts[i - 1]!) : 0), hi = g.slice(), lo = g.slice();
    for (let i = 1; i < g.length; i++) { hi[i] = Math.min(hi[i]!, hi[i - 1]! + hard * L[i]!); lo[i] = Math.max(lo[i]!, lo[i - 1]! - hard * L[i]!); }
    for (let i = g.length - 2; i >= 0; i--) { hi[i] = Math.min(hi[i]!, hi[i + 1]! + hard * L[i + 1]!); lo[i] = Math.max(lo[i]!, lo[i + 1]! - hard * L[i + 1]!); }
    const lean = w.mover === 'train' ? 0.16 : w.kind === 'motorway' ? 0.25 : 0.5;
    let z = g.map((_, i) => hi[i]! + (lo[i]! - hi[i]!) * lean);
    for (let k = 0; k < 6; k++) z = z.map((v, i) => {
      if (!i || i === z.length - 1) return v;
      const t = L[i]! / (L[i]! + L[i + 1]! || 1); return v + 0.4 * (z[i - 1]! + (z[i + 1]! - z[i - 1]!) * t - v);
    });
    if (w.mover === 'barge') {
      let y = g[0]!;
      z = g.map(v => { while (v - y > 2.4) y += 2.4; while (y - v > 2.4) y -= 2.4; return y; });
    }
    return z;
  }
  near(x: number, y: number, ok?: (w: Way) => boolean): { w: Way; d: number; z: number; i: number; t: number } | null {
    let b: { w: Way; d: number; z: number; i: number; t: number } | null = null;
    for (const { w, i } of this.ix.at(x, y)) {
      if (w.gone || ok && !ok(w)) continue;
      const [q, t] = near(w.pts[i - 1]!, w.pts[i]!, x, y), d = Math.sqrt(q);
      if (!b || d - w.width / 2 < b.d - b.w.width / 2) b = { w, d, z: w.z[i - 1]! + (w.z[i]! - w.z[i - 1]!) * t, i, t };
    }
    return b;
  }
  crossings(w: Way, year: number): Work[] {
    const R = this.R, out: Work[] = [], p = resample(w.pts, 6);
    const z = (q: Point2) => { const n = this.near(q[0], q[1], x => x === w); return n ? n.z : 0; };
    let k = 0;
    const span = (i0: number, i1: number, kind: Work['kind'], why: string, clear: number) => {
      const line = p.slice(i0, i1 + 1).map(q => [q[0], q[1], z(q)] as [number, number, number]);
      if (line.length > 1) {
        out.push({
          id: `${w.id}-${kind}-${++k}`, kind, way: w.id, mover: w.mover, line, width: w.width, clear,
          under: line.map(q => R.high(q[0], q[1], 2)), year, repair: 0.7, why,
        });
      }
    };
    let a = -1;
    for (let i = 0; i <= p.length; i++) {
      const q = p[i], s = q && R.stream(q[0], q[1]), wet = q ? !!s && s.d < s.w / 2 + 1.5 || !!R.sea[R.cell(q[0], q[1])] : false;
      if (wet && a < 0) a = i;
      if (!wet && a >= 0) {
        const m = p[Math.min(p.length - 1, (a + i) >> 1)]!, st = R.stream(m[0], m[1]), wide = (i - a) * 6;
        if (w.kind === 'path' || w.kind === 'lane' && (st?.w ?? 99) < 5) {
          span(Math.max(0, a - 1), Math.min(p.length - 1, i), 'ford', `the stream is ${(st?.w ?? 0).toFixed(0)} m wide and shallow here`, 0);
        } else {
          span(Math.max(0, a - 2), Math.min(p.length - 1, i + 1), 'bridge',
            `${wide} m of water; the banks are firm on both sides and going round would cost more than the span`, w.kind === 'canal' ? 0 : 1.5);
        }
        a = -1;
      }
    }
    if (w.mover === 'train' || w.kind === 'motorway') {
      let s = -1, was = '';
      const kind = (q: Point2) => {
        const g = R.high(q[0], q[1], 10), d = z(q) - g;
        return d < -17 ? 'tunnel' : d < -2.5 ? 'cutting' : d > 11 ? 'bridge' : d > 2 ? 'bank' : '';
      };
      for (let i = 0; i <= p.length; i++) {
        const t = i < p.length ? kind(p[i]!) : '';
        if (t !== was) {
          if (was && i - s > 2) {
            const d = p.slice(s, i).reduce((m, q) => Math.max(m, Math.abs(z(q) - R.high(q[0], q[1], 10))), 0);
            const why = was === 'tunnel' ? `the ridge stands ${d.toFixed(0)} m over the line; a cutting that deep costs more than boring`
              : was === 'cutting' ? `${d.toFixed(0)} m of ground taken off to hold 1 in ${Math.round(1 / MOVERS[w.mover].grade)}`
                : was === 'bank' ? `earth from the cuttings, ${d.toFixed(0)} m high, holds the grade`
                  : `the valley is ${d.toFixed(0)} m deep: arches cost less than a bank`;
            span(s, i - 1, was as Work['kind'], why, 5);
          }
          s = i; was = t;
        }
      }
    }
    if (w.mover === 'barge') for (let i = 1; i < w.pts.length; i++) {
      const d = w.z[i]! - w.z[i - 1]!;
      if (Math.abs(d) > 0.5) {
        const q = w.pts[i]!, n = Math.round(Math.abs(d) / 2.4);
        out.push({
          id: `${w.id}-lock-${++k}`, kind: 'lock', way: w.id, mover: 'barge',
          line: [[w.pts[i - 1]![0], w.pts[i - 1]![1], w.z[i - 1]!], [q[0], q[1], w.z[i]!]],
          width: 4.6, clear: 0, under: [w.z[i - 1]! - 2, w.z[i]! - 2], year, repair: 0.7,
          why: `the land ${d > 0 ? 'rises' : 'falls'} ${Math.abs(d).toFixed(1)} m here; ${n > 1 ? `${n} chambers in a flight` : 'one chamber'} of 2.4 m`,
          need: { rise: Math.abs(d), chambers: n },
        });
      }
    }
    return out;
  }
}
export function eased(l: Point2[], r: number): Point2[] {
  const p = l.map(q => [q[0], q[1]] as Point2), w = 3;
  for (let t = 0; t < 4000; t++) {
    let bad = 0;
    for (let i = 1; i < p.length - 1; i++) {
      const a = p[Math.max(0, i - w)]!, b = p[i]!, c = p[Math.min(p.length - 1, i + w)]!;
      const A = dist(a, b), B = dist(b, c), C = dist(a, c);
      const k = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
      if (k < 1e-6 || A * B * C / (4 * k) >= r) continue;
      bad++;
      for (let j = Math.max(1, i - 1); j <= Math.min(p.length - 2, i + 1); j++) {
        const u = p[j - 1]!, v = p[j + 1]!;
        p[j] = [p[j]![0] + 0.5 * ((u[0] + v[0]) / 2 - p[j]![0]), p[j]![1] + 0.5 * ((u[1] + v[1]) / 2 - p[j]![1])];
      }
    }
    if (!bad) break;
  }
  return p;
}
export const tightest = (l: Point2[]): number => {
  const p = resample(l, 40); let r = 1e9;
  for (let i = 2; i < p.length - 2; i++) {
    const a = p[i - 2]!, b = p[i]!, c = p[i + 2]!;
    const k = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    const A = dist(a, b) * dist(b, c) * dist(a, c);
    if (k > 1e-6) r = Math.min(r, A / (4 * k));
  }
  return r;
};
export { length, sat, smooth, type Stream };
