// source: cloud/settlements d2f53bc62 settlements/coast.ts
import { CELL_WIDTH_M, Heap, GRID_SIDE, type Region, WIDE, sat, smooth } from './index.ts';
import { type Point2, along, dist, length, relax, resample, toLine } from './geo.ts';
import type { World } from '../growth/history.ts';
import type { Towns } from '../towns.ts';
import type { Place } from '../places.ts';
import type { Work } from '../../../../life/alien/town-plans/plot.ts';
export interface Buoy { at: Point2; side: number; depth: number; why: string }
export interface Berth { at: Point2; turn: number; size: number; year: number; gone: number; place: number }
export interface Light { at: Point2; ground: number; high: number; range: number; year: number; why: string }
// source: horizon formula 2.08(sqrt h + sqrt eye) nmi (m in)
export const seen = (h: number, eye = 5): number => 2.08 * (Math.sqrt(Math.max(0, h)) + Math.sqrt(eye)) * 1.852;
export class Coast {
  W: World; R: Region; T: Towns; lane: Point2[] = []; buoys: Buoy[] = []; berths: Berth[] = []; lights: Light[] = [];
  arms: Work[] = []; quays: { line: Point2[]; year: number; gone: number; place: number }[] = []; shore: Point2[][];
  constructor(T: Towns, shore: Point2[][]) {
    this.T = T; this.W = T.W; this.R = T.W.R; this.shore = shore.filter(l => l.length > 30);
  }
  depth(x: number, y: number): number {
    const i = this.R.cell(x, y); return this.R.sea[i] ? Math.max(0, -this.R.get(this.R.h, x, y)) : -1;
  }
  edge(p: Point2, wide = 160): { p: Point2; t: Point2; out: Point2; line: Point2[]; s: number } | null {
    let b: { line: Point2[]; s: number; d: number } | null = null;
    for (const l of this.shore) {
      if (!l.some(q => dist(q, p) < 2500)) continue;
      const q = toLine(l, ...p); if (!b || q.d < b.d) b = { line: l, s: q.s, d: q.d };
    }
    if (!b) return null;
    const a = along(b.line, Math.max(0, b.s - wide)).p, c = along(b.line, Math.min(length(b.line), b.s + wide)).p;
    const L = dist(a, c) || 1, t: Point2 = [(c[0] - a[0]) / L, (c[1] - a[1]) / L];
    let out: Point2 = [-t[1], t[0]];
    const q = along(b.line, b.s).p;
    const f = (k: number) => [120, 240, 400].reduce((s, r) => s + this.depth(q[0] + out[0] * r * k, q[1] + out[1] * r * k), 0);
    if (f(-1) > f(1)) out = [t[1], -t[0]];
    return { p: q, t, out, line: b.line, s: b.s };
  }
  win(
    p: Place, year: number, len: number, deep: number, most: number, shift = 0, back = 70,
  ): { front: [Point2, Point2]; ring: Point2[]; out: Point2; t: Point2 } | null {
    const e = this.edge(p.at, len / 2); if (!e) return null;
    const c: Point2 = [e.p[0] + e.t[0] * shift, e.p[1] + e.t[1] * shift];
    let d = 20;
    for (; d < most; d += 10) {
      let m = 0;
      for (let k = -3; k <= 3; k++) m += this.depth(c[0] + e.t[0] * k * len / 7 + e.out[0] * d, c[1] + e.t[1] * k * len / 7 + e.out[1] * d) / 7;
      if (m > deep) break;
    }
    const at = (u: number, v: number): Point2 => [c[0] + e.t[0] * u + e.out[0] * v, c[1] + e.t[1] * u + e.out[1] * v];
    let r = [at(-len / 2, -back), at(len / 2, -back), at(len / 2, d), at(-len / 2, d)];
    let s = 0;
    for (let i = 0; i < 4; i++) { const a = r[i]!, b = r[(i + 1) % 4]!; s += a[0] * b[1] - b[0] * a[1]; }
    if (s < 0) r = r.reverse();
    void year;
    return { front: [at(-len / 2, d), at(len / 2, d)], ring: r, out: e.out, t: e.t };
  }
  private quay(front: [Point2, Point2], out: Point2, year: number, place: number, size: number, gap: number): void {
    for (const q of this.quays) if (q.place === place && q.gone > year) {
      const m = q.line[1] ? [(q.line[0]![0] + q.line[1]![0]) / 2, (q.line[0]![1] + q.line[1]![1]) / 2] as Point2 : q.line[0]!;
      if (toLine([front[0], front[1]], ...m).d < 400) q.gone = year;
    }
    for (const b of this.berths) if (b.place === place && b.gone > year && size > b.size) b.gone = year;
    this.quays.push({ line: [front[0], front[1]], year, gone: 1e9, place });
    const L = dist(front[0], front[1]), t: Point2 = [(front[1][0] - front[0][0]) / L, (front[1][1] - front[0][1]) / L];
    const turn = Math.atan2(t[1], t[0]);
    for (let s = size * 0.7; s < L - size * 0.5; s += size + gap) {
      this.berths.push({
        at: [front[0][0] + t[0] * s + out[0] * size * 0.09, front[0][1] + t[1] * s + out[1] * size * 0.09],
        turn, size, year, gone: 1e9, place,
      });
    }
  }
  to(year: number): void {
    const W = this.W, T = this.T; if (!this.shore.length) return;
    for (const p of W.places) {
      if (!p.port && p !== W.chief) continue;
      const k = W.places.indexOf(p), chief = p === W.chief;
      if (year === 1200 && !chief) {
        const e = this.edge(p.at, 60); if (!e || dist(e.p, p.at) > 500) continue;
        const w = this.win(p, year, 46, 1.6, 26, 0, 14)!;
        T.fill.push({ ring: w.ring, year }); this.quay(w.front, w.out, year, k, 9, 5);
        if (this.R.open(e.p[0] + e.out[0] * 200, e.p[1] + e.out[1] * 200) > 0.9) this.arm(e, w.front, year, k);
      }
      if (!chief) continue;
      if (year === 1200) {
        const w = this.win(p, year, 150, 2, 30, 0, 25);
        if (w) { T.fill.push({ ring: w.ring, year }); this.quay(w.front, w.out, year, k, 18, 8); }
        this.channel(year); this.beacon(year);
      }
      if (year === 1700) {
        const w = this.win(p, year, 420, 3, 60, 0, 25);
        if (w) { T.fill.push({ ring: w.ring, year }); this.quay(w.front, w.out, year, k, 32, 10); }
      }
      if (year === 1850) {
        const w = this.win(p, year, 1050, 5, 190, 120, 40);
        if (w) {
          T.fill.push({ ring: w.ring, year }); T.yard(w.ring, 'shed', year, k);
          this.quay(w.front, w.out, year, k, 75, 14); this.piers(w, year, k, 5, 150, 26, 75);
        }
      }
      if (year === 1980) {
        const w = this.berth(p, 1350, 420);
        if (w) { T.fill.push({ ring: w.ring, year }); T.yard(w.ring, 'port', year, k); this.quay(w.front, w.out, year, k, 300, 45); }
      }
    }
  }
  private berth(p: Place, len: number, most: number): { front: [Point2, Point2]; ring: Point2[]; out: Point2; t: Point2 } | null {
    let best: { front: [Point2, Point2]; ring: Point2[]; out: Point2; t: Point2 } | null = null, bs = 0;
    for (const l of this.shore) {
      if (!l.some(q => dist(q, p.at) < 6000)) continue;
      const L = length(l);
      for (let s = 200; s < L - 200; s += 90) {
        const c = along(l, s).p, D = dist(c, p.at); if (D > 6000 || D < 1300) continue;
        const a = along(l, Math.max(0, s - 500)).p, b = along(l, Math.min(L, s + 500)).p, m = dist(a, b) || 1;
        for (const turn of [-0.3, 0, 0.3]) for (const k of [1, -1]) {
          const g = Math.atan2(b[1] - a[1], b[0] - a[0]) + turn, t: Point2 = [Math.cos(g), Math.sin(g)];
          const out: Point2 = [-t[1] * k, t[0] * k];
          const P = (u: number, v: number): Point2 => [c[0] + t[0] * u + out[0] * v, c[1] + t[1] * u + out[1] * v];
          void m; let sea = 0, deep = 0, n = 0;
          for (let u = -len / 2; u <= len / 2; u += 90) for (let v = 40; v <= most + 160; v += 65) {
            const d = this.depth(...P(u, v)); n++; if (d > 0) sea++;
            if (v > most) deep += Math.min(12, Math.max(0, d)) / 3 / (len / 90);
          }
          sea /= n; if (sea < 0.86) continue;
          const front: [Point2, Point2] = [P(-len / 2, most), P(len / 2, most)];
          const lane = Math.min(...this.lane.filter((_, i) => i % 3 === 0).map(q => toLine([front[0], front[1]], ...q).d));
          if (lane < 170) continue;
          const v = sea * 2 + deep / 8 - D / 9000 - lane / 9000 - (this.W.net.near(...P(0, -60)) ? 0 : 0.2);
          if (v > bs) {
            bs = v;
            let r = [P(-len / 2, -50), P(len / 2, -50), P(len / 2, most), P(-len / 2, most)];
            if (k < 0) r = r.reverse();
            best = { front, ring: r, out, t };
          }
        }
      }
    }
    return best;
  }
  private piers(
    w: { front: [Point2, Point2]; out: Point2; t: Point2 }, year: number, place: number,
    n: number, long: number, wide: number, size: number,
  ): void {
    const L = dist(...w.front);
    for (let i = 0; i < n; i++) {
      const s = L * (i + 0.5) / n;
      const a: Point2 = [w.front[0][0] + (w.front[1][0] - w.front[0][0]) * s / L, w.front[0][1] + (w.front[1][1] - w.front[0][1]) * s / L];
      const t: Point2 = [(w.front[1][0] - w.front[0][0]) / L, (w.front[1][1] - w.front[0][1]) / L];
      const P = (u: number, v: number): Point2 => [a[0] + t[0] * u + w.out[0] * v, a[1] + t[1] * u + w.out[1] * v];
      let r = [P(-wide / 2, -5), P(wide / 2, -5), P(wide / 2, long), P(-wide / 2, long)];
      const s2 = r.reduce((q, p0, j) => q + p0[0] * r[(j + 1) % 4]![1] - r[(j + 1) % 4]![0] * p0[1], 0);
      if (s2 < 0) r = r.reverse();
      this.T.fill.push({ ring: r, year });
      for (const e of [-1, 1]) if (i % 2 === (e > 0 ? 0 : 1)) {
        this.berths.push({
          at: P(e * (wide / 2 + size * 0.09), long * 0.55), turn: Math.atan2(w.out[1], w.out[0]),
          size, year, gone: 1e9, place,
        });
      }
    }
  }
  private arm(e: { p: Point2; t: Point2; out: Point2 }, front: [Point2, Point2], year: number, place: number): void {
    const f = (s: number) => this.R.open(e.p[0] + e.t[0] * s * 250 + e.out[0] * 180, e.p[1] + e.t[1] * s * 250 + e.out[1] * 180);
    const s = f(1) > f(-1) ? 1 : -1, r = 62, pts: Point2[] = [];
    void front;
    for (let k = 0; k <= 10; k++) {
      const a = k / 10 * 1.85, u = s * r * 1.15 * Math.cos(a), v = r * 1.05 * Math.sin(a) - 6;
      pts.push([e.p[0] + e.t[0] * u + e.out[0] * v, e.p[1] + e.t[1] * u + e.out[1] * v]);
    }
    const deep = Math.max(...pts.map(p => this.depth(...p)));
    this.arms.push({
      id: `arm-${place + 1}`, kind: 'breakwater', way: '', mover: 'boat',
      line: pts.map(p => [p[0], p[1], this.W.R.set.tide / 2 + 2.4]), width: 5, clear: 0,
      under: pts.map(p => -Math.max(0, this.depth(...p))), year, repair: 0.6,
      why: `the sea runs in from this side; the arm stands in ${deep.toFixed(0)} m and leaves a mouth to leeward`,
    });
  }
  private channel(year: number): void {
    void year;
    const R = this.R, e = this.edge(this.W.chief.at)!;
    const cost = new Float32Array(GRID_SIDE * GRID_SIDE).fill(1e18), up = new Int32Array(GRID_SIDE * GRID_SIDE).fill(-1);
    const q = new Heap(), deep = new Heap(), off = new Float32Array(GRID_SIDE * GRID_SIDE).fill(1e9);
    for (let i = 0; i < GRID_SIDE * GRID_SIDE; i++) if (!R.sea[i] || R.h[i]! > -6) { off[i] = 0; deep.push(0, i); }
    const nb = [1, -1, GRID_SIDE, -GRID_SIDE, GRID_SIDE + 1, GRID_SIDE - 1, 1 - GRID_SIDE, -GRID_SIDE - 1];
    while (deep.n) {
      const i = deep.pop(), d = deep.top; if (d > off[i]! + 0.01 || d > 800) continue;
      for (let a = 0; a < 8; a++) {
        const j = i + nb[a]!; if (j < 0 || j >= GRID_SIDE * GRID_SIDE) continue;
        const v = d + (a > 3 ? 1.414 : 1) * CELL_WIDTH_M; if (v < off[j]!) { off[j] = v; deep.push(v, j); }
      }
    }
    let a = R.cell(e.p[0] + e.out[0] * 60, e.p[1] + e.out[1] * 60);
    for (let r = 60; !R.sea[a] && r < 600; r += 20) a = R.cell(e.p[0] + e.out[0] * r, e.p[1] + e.out[1] * r);
    cost[a] = 0; q.push(0, a); let end = -1;
    while (q.n) {
      const i = q.pop(), d = q.top; if (d > cost[i]! + 0.05) continue;
      const x = i % GRID_SIDE, y = (i / GRID_SIDE) | 0;
      if ((x < 3 || y < 3 || x > GRID_SIDE - 4 || y > GRID_SIDE - 4) && off[i]! > 300) { end = i; break; }
      if (x < 1 || y < 1 || x > GRID_SIDE - 2 || y > GRID_SIDE - 2) continue;
      for (let k = 0; k < 8; k++) {
        const j = i + nb[k]!; if (!R.sea[j]) continue;
        const v = d + (k > 3 ? 1.414 : 1) * CELL_WIDTH_M * (1 + 14 * smooth(9, 2, -R.h[j]!) + 2.5 * smooth(260, 30, off[j]!));
        if (v < cost[j]!) { cost[j] = v; up[j] = i; q.push(v, j); }
      }
    }
    if (end < 0) return;
    const c: Point2[] = []; for (let i = end; i >= 0; i = up[i]!) c.push(R.at(i)); this.lane = relax(c, 24);
    const p = resample(this.lane, 60), half = 95; let last = -1e9;
    for (let i = 3; i < p.length - 3; i++) {
      const u: Point2 = [p[i + 3]![0] - p[i - 3]![0], p[i + 3]![1] - p[i - 3]![1]];
      const v: Point2 = [p[i]![0] - p[i - 3]![0], p[i]![1] - p[i - 3]![1]];
      const w: Point2 = [p[i + 3]![0] - p[i]![0], p[i + 3]![1] - p[i]![1]];
      const bend = Math.abs(v[0] * w[1] - v[1] * w[0]) / (Math.hypot(...v) * Math.hypot(...w));
      const L = Math.hypot(...u), n: Point2 = [-u[1] / L, u[0] / L], room = off[R.cell(...p[i]!)]!;
      const gap = room < 160 ? 420 : bend > 0.12 ? 600 : room < 500 ? 1100 : 1e9;
      if (i * 60 - last < gap) continue;
      last = i * 60;
      for (const s of [1, -1]) {
        const at: Point2 = [p[i]![0] + n[0] * half * s, p[i]![1] + n[1] * half * s], d = this.depth(...at);
        if (d > 0.8 && (room < 500 || s * Math.sign(v[0] * w[1] - v[1] * w[0]) > 0)) {
          this.buoys.push({
            at, side: s > 0 ? -1 : 1, depth: d,
            why: room < 160 ? 'deep water is narrow here' : bend > 0.12 ? 'the channel turns here' : 'a shoal lies near',
          });
        }
      }
    }
  }
  private beacon(year: number): void {
    const R = this.R, L = resample(this.lane, 150), cand: { p: Point2; v: number; z: number }[] = [];
    for (let y = 4; y < GRID_SIDE - 4; y += 3) for (let x = 4; x < GRID_SIDE - 4; x += 3) {
      const i = y * GRID_SIDE + x; if (R.sea[i] || R.salt[i]! > 110 || R.slope[i]! > 0.35) continue;
      const p = R.at(i); let v = 0, near = 1e9;
      for (const q of L) {
        const d = dist(p, q); if (d < near) near = d; if (d > 7000) continue;
        let ok = true;
        for (let t = 0.12; t < 1; t += 0.11) {
          if (R.h[R.cell(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)]! > R.h[i]! + 16) { ok = false; break; }
        }
        if (ok) v += 1;
      }
      if (near > 1600) continue;
      cand.push({ p, v: v / L.length * (1 + 0.5 * smooth(1600, 300, near)) + 0.10 * R.open(p[0], p[1]) + 0.004 * R.h[i]!, z: R.h[i]! });
    }
    cand.sort((a, b) => b.v - a.v);
    for (const c of cand) {
      if (this.lights.length > 1) break;
      if (this.lights.some(l => dist(l.at, c.p) < 4500)) continue;
      const tower = Math.max(9, 36 - c.z), high = c.z + tower - R.set.tide / 2;
      this.lights.push({
        at: c.p, ground: c.z, high, range: seen(high), year: year < 1700 ? 1760 : year,
        why: `this headland sees ${(100 * Math.min(1, c.v)).toFixed(0)} % of the way in; a tower of ${tower.toFixed(0)} m on ${c.z.toFixed(0)} m of ground is seen ${seen(high).toFixed(0)} km off`,
      });
    }
  }
}
export { WIDE, sat };
