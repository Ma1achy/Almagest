// source: cloud/settlements d2f53bc62 settlements/towns.ts
import type { World } from './growth/history.ts';
import { type Point2, Index, along, area, box, centre, dist, inside, length, overlap, resample, toLine } from './land/geo.ts';
import { hash as H, type Piece, contour } from './land/fields.ts';
import { Coast } from './land/coast.ts';
import { CELL_WIDTH_M, noise, sat, smooth } from './land/index.ts';
import type { Use } from '../../../life/alien/town-plans/plot.ts';
import type { Way } from './land/ways.ts';
import type { Place } from './places.ts';
import { type Era, ERAS, developBlock, developPiece, renewTown, spreadTown } from './growth/develop.ts';
export interface Lot {
  id: number; ring: Point2[]; front: number[]; way: string; use: Use; year: number; gone: number;
  wealth: number; storeys: number; closed: boolean; bodies: number; price: number; place: number; c: Point2; plan: Era['form'];
}
export class Towns {
  W: World; lots: Lot[] = []; ix = new Index<Lot>(60); private seq = 0;
  streets: { line: Point2[]; width: number; year: number; place: number; id: string }[] = [];
  sx = new Index<{ line: Point2[]; i: number; width: number; year: number; k: number }>(80);
  walls: { ring: Point2[]; year: number; gone: number; place: number }[] = [];
  greens: { ring: Point2[]; year: number; use: Use; place: number }[] = [];
  taken = new Map<number, number>();
  fill: { ring: Point2[]; year: number }[] = [];
  private begun = new Set<number>();
  yards: { ring: Point2[]; kind: 'shed' | 'port'; year: number; place: number }[] = [];
  coast?: Coast; done = 0;
  constructor(W: World) { this.W = W; }
  built(id: number, year: number): boolean { return (this.taken.get(id) ?? 1e9) <= year; }
  live(year: number): Lot[] { return this.lots.filter(l => l.year <= year && l.gone > year); }
  free(r: Point2[], year: number, own?: string, steep = 0.24 + 0.25 * this.W.p.food.paddy, block = false): boolean {
    const { R, net } = this.W, c = centre(r), rim: Point2[] = [];
    r.forEach((p, i) => {
      const q = r[(i + 1) % r.length]!, k = Math.max(1, Math.ceil(dist(p, q) / 4));
      for (let j = 0; j < k; j++) rim.push([p[0] + (q[0] - p[0]) * j / k, p[1] + (q[1] - p[1]) * j / k]);
    });
    for (const p of rim) { const s = R.stream(...p); if (s && s.d < s.w / 2 + 3) return false; }
    for (const p of [c, ...r]) {
      const i = R.cell(...p);
      if (R.sea[i] && !this.fill.some(f => f.year <= year && inside(f.ring, ...p)) || R.slope[i]! > steep) return false;
      const s = R.stream(...p); if (s && s.d < s.w / 2 + 4) return false;
    }
    const b = box(r);
    if (block) for (const v of this.sx.find(b)) {
      const p = v.line[v.i - 1]!, q = v.line[v.i]!, n = Math.max(2, Math.ceil(dist(p, q) / 3));
      for (let j = 0; j <= n; j++) {
        const x = p[0] + (q[0] - p[0]) * j / n, y = p[1] + (q[1] - p[1]) * j / n;
        if (x > b[0] && x < b[2] && y > b[1] && y < b[3] && inside(r, x, y) && toLine([...r, r[0]!], x, y).d > 1.2) return false;
      }
    }
    if (this.ix.find(b).some(l => l.gone > year && overlap(l.ring, r, 0.25))) return false;
    if (this.greens.some(g => overlap(g.ring, r, 0.5))) return false;
    for (const p of [c, ...rim]) {
      const w = net.near(p[0], p[1], v => v.id !== own && v.year <= Math.max(year + 15, 1200) && v.kind !== 'path');
      if (w && w.d < w.w.width / 2 + 0.5) return false;
      if (block) continue;
      const s = this.street(p[0], p[1], year); if (s && s.line !== own && s.d < s.width / 2 - 0.2) return false;
    }
    return true;
  }
  street(x: number, y: number, year = 1e9): { d: number; width: number; line: string } | null {
    let b: { d: number; width: number; line: string } | null = null;
    for (const s of this.sx.at(x, y)) {
      if (s.year > year) continue;
      const t = toLine([s.line[s.i - 1]!, s.line[s.i]!], x, y);
      if (!b || t.d < b.d) b = { d: t.d, width: s.width, line: this.streets[s.k]!.id };
    }
    return b;
  }
  lay(line: Point2[], width: number, year: number, place: number, id = `street-${this.streets.length + 1}`): string {
    const k = this.streets.push({ line, width, year, place, id }) - 1;
    for (let i = 1; i < line.length; i++) this.sx.add(box([line[i - 1]!, line[i]!], width / 2 + 2), { line, i, width, year, k });
    return id;
  }
  add(l: Omit<Lot, 'id' | 'gone' | 'c'>): Lot {
    const q: Lot = { ...l, id: ++this.seq, gone: 1e9, c: centre(l.ring) };
    this.lots.push(q); this.ix.add(box(q.ring), q); return q;
  }
  row(
    line: Point2[], width: number, way: string, side: number, s0: number, s1: number,
    o: { wide: () => number; deep: number; year: number; place: number; closed: boolean; storeys: number; bodies: number; limit: number; gap?: () => number; use?: (u: number) => Use },
  ): number {
    let n = 0, s = s0;
    while (s < s1 && n < o.limit) {
      const w = o.wide(), a = along(line, s), b = along(line, Math.min(s1, s + w)); if (s + w > s1 + 1) break;
      const e = width / 2 + 0.6, P = (q: { p: Point2; d: Point2 }, k: number): Point2 => [q.p[0] - q.d[1] * side * k, q.p[1] + q.d[0] * side * k];
      let ok = false;
      for (const f of [1, 0.65, 0.42]) {
        const d = e + o.deep * f; let r = [P(a, e), P(b, e), P(b, d), P(a, d)];
        if (side < 0) r = [r[1]!, r[0]!, r[3]!, r[2]!];
        if (area(r) < w * o.deep * f * 0.5 || !this.free(r, o.year, way)) continue;
        const id = this.seq;
        this.add({
          ring: r, front: [0], way, use: o.use?.(H(id, 7)) ?? 'home', year: o.year,
          wealth: sat(0.15 + 0.5 * H(id, 3) ** 2 + 0.3 * smooth(9, 24, w)),
          storeys: o.storeys, closed: o.closed, bodies: o.bodies, price: 1, place: o.place, plan: 'row',
        });
        n++; ok = true; break;
      }
      s += ok ? w + (o.gap?.() ?? 0) : Math.max(4, w * 0.5);
    }
    return n;
  }
  old(p: Place, year: number, bodies: number): void {
    const { net, W } = { net: this.W.net, W: this.W }, k = W.places.indexOf(p), town = p.rank > 1, house = 4.7;
    const have = () => this.lots.reduce((s, l) => s + (l.place === k && l.gone > year ? l.bodies : 0), 0);
    const hab = W.p.habits ?? {}, order = W.p.share.order, sd = k * 131 + 7;
    let need = bodies - have(); if (need < 5) return;
    if (!this.begun.has(k)) { this.begun.add(k); this.heart(p, k, year); }
    for (let ring = 0; ring < 26 && need > 4; ring++) {
      const r1 = (town ? 55 : 45) + ring * (town ? 38 : 34);
      const lines: { line: Point2[]; width: number; id: string }[] = [
        ...net.ways.filter(w => w.year <= year && w.kind !== 'path' && w.kind !== 'rail' && w.kind !== 'canal' && w.kind !== 'motorway' && w.pts.some(q => dist(q, p.at) < r1 + 60))
          .map(w => ({ line: w.pts, width: w.width + 1.5, id: w.id })),
        ...this.streets.filter(s => s.place === k && s.year <= year).map(s => ({ line: s.line, width: s.width, id: s.id })),
      ];
      for (const l of lines) {
        const L = length(l.line), n = Math.max(1, Math.round(L / 12)); let a = -1;
        for (let i = 0; i <= n + 1; i++) {
          const q = i <= n ? along(l.line, L * i / n).p : null;
          const on = !!q && dist(q, p.at) < r1 * (0.8 + 0.35 * noise(q[0] / 90, q[1] / 90, k, 3));
          if (on && a < 0) a = i;
          if (!on && a >= 0) {
            const s0 = Math.max(4, L * a / n), s1 = Math.min(L - 3, L * (i - 1) / n);
            for (const side of H(sd, ring) < 0.5 ? [1, -1] : [-1, 1]) {
              if (need < 5) break;
              const near = smooth(260, 30, r1), u = (z: number) => H(this.seq * 3 + z, sd);
              const c = this.row(l.line, l.width, l.id, side, s0, s1, {
                wide: town ? () => (near > 0.5 ? 5.2 : 7.2) * (1 + 0.35 * Math.floor(u(1) * 2.4) * 0.8) : () => 13 + 13 * u(1),
                gap: town ? undefined : () => u(2) < (hab.closed ?? 0.3) ? 0 : 3 + 26 * u(3) ** 2,
                deep: town ? 38 + 22 * u(4) : 38 + 26 * u(4), year, place: k,
                closed: (town && r1 < 330) || (hab.closed ?? 0) > 0.8, storeys: town ? (near > 0.4 ? 3 : 2) : 1.5,
                bodies: house * (town ? 1.15 : 1), limit: Math.ceil(need / house),
                use: t => town
                  ? (near > 0.3 ? t < 0.55 ? 'home-shop' : t < 0.62 ? 'trade-inn' : 'home' : t < 0.12 ? 'home-shop' : t < 0.17 ? 'work-smith' : 'home')
                  : p.port && !p.land ? 'home' : t < 0.4 ? 'home-farm' : 'home',
              });
              need -= c * house * (town ? 1.15 : 1);
            }
            a = -1;
          }
        }
      }
      if (town || ring > 5) {
        const want = town ? 2 + Math.floor(ring / 3) : 1; let made = 0;
        for (let t = 0; t < 14 && made < want; t++) {
          const l = lines[Math.floor(H(t + ring * 31, sd) * lines.length)]!; if (!l) break;
          const L = length(l.line), s = L * (0.05 + 0.9 * H(t + ring * 17, sd + 1)), q = along(l.line, s);
          if (dist(q.p, p.at) > r1 * 0.9 || dist(q.p, p.at) < 25) continue;
          const dir = H(t, sd + ring) < 0.5 ? 1 : -1;
          if (this.branch(q.p, [-q.d[1] * dir, q.d[0] * dir], k, year, l.id, town ? 5.5 + 2 * order : 4, town ? 75 : 90)) made++;
        }
      }
    }
    for (const s of this.streets) if (s.place === k && s.year === year && !this.greens.some(g => dist(g.ring[0]!, s.line[0]!) < 1) && !this.lots.some(l => l.way === s.id)) {
      s.year = 1e12; for (const q of this.sx.items) if (q.it.line === s.line) q.it.year = 1e12;
    }
    if (town && year >= 1240 && year < 1500 && !this.walls.some(w => w.place === k) && W.p.share.war > 0.1) this.wall(k, year);
  }
  private heart(p: Place, k: number, year: number): void {
    const R = this.W.R, town = p.rank > 1; let best: Point2 | null = null, bs = -1e9;
    for (let t = 0; t < 160; t++) {
      const a = t * 2.4, d = 22 + 8 * Math.sqrt(t), q: Point2 = [p.at[0] + d * Math.cos(a), p.at[1] + d * Math.sin(a)], i = R.cell(...q);
      if (R.sea[i] || R.slope[i]! > 0.16) continue;
      const r = this.square(q, 24, town ? 30 : 24, 0.05); if (!this.free(r, year)) continue;
      const v = 0.12 * (R.high(...q, 10) - R.high(...p.at, 10)) - d / 55;
      if (v > bs) { bs = v; best = q; }
    }
    if (best) this.add({
      ring: this.square(best, 24, town ? 30 : 24, 0.05), front: [0], way: '',
      use: town && k === this.W.places.indexOf(this.W.chief) ? 'sacred-great' : 'sacred-small',
      year: Math.min(year, 1100), wealth: 0.8, storeys: 1, closed: false, bodies: 0, price: 1, place: k, plan: 'row',
    });
    const w = this.W.net.near(...p.at) ?? null; let at = p.at, t = H(k, 5) * 3;
    if (w) { const s = w.w.pts[w.i]!, q = w.w.pts[w.i - 1]!; at = [(s[0] + q[0]) / 2, (s[1] + q[1]) / 2]; t = Math.atan2(s[1] - q[1], s[0] - q[0]); }
    const hab = this.W.p.habits?.green ?? 0.5;
    if (town || H(k, 6) < hab) {
      const L = town ? (p.rank === 3 ? 62 : 48) : 34 + 26 * H(k, 8), B = town ? 17 : 13 + 9 * H(k, 9), off = B * 0.72;
      const c: Point2 = [at[0] - Math.sin(t) * off, at[1] + Math.cos(t) * off];
      const g = [[-L, -B * 0.75], [L, -B * 0.9], [L * 0.8, B * 0.7], [-L * 0.95, B]]
        .map(([u, v]) => [c[0] + u! * Math.cos(t) - v! * Math.sin(t), c[1] + u! * Math.sin(t) + v! * Math.cos(t)] as Point2);
      if (g.every(q => { const i = R.cell(...q); return !R.sea[i] && R.slope[i]! < 0.2; }) && !this.ix.find(box(g)).some(l => overlap(l.ring, g, 0.3))) {
        this.greens.push({ ring: g, year, use: town ? 'trade-market' : 'open-green', place: k });
        this.lay([...g, g[0]!], town ? 6 : 4, year, k);
      }
    }
  }
  private square(c: Point2, a: number, b: number, t: number): Point2[] {
    return [[-a, -b], [a, -b], [a, b], [-a, b]].map(([u, v]) => [c[0] + u! * Math.cos(t) - v! * Math.sin(t), c[1] + u! * Math.sin(t) + v! * Math.cos(t)] as Point2);
  }
  branch(from: Point2, d: Point2, place: number, year: number, own: string, width: number, apart: number): boolean {
    const { R, net } = this.W, pts: Point2[] = [from];
    let t = Math.atan2(d[1], d[0]) + 0.35 * (H(this.streets.length, place) - 0.5);
    const need = 60 + 170 * H(this.streets.length + 3, place); let q = from, hit = false;
    for (let s = 10; s < 330; s += 10) {
      const g: Point2 = [R.get(R.gx, ...q), R.get(R.gy, ...q)], up = g[0] * Math.cos(t) + g[1] * Math.sin(t);
      if (Math.abs(up) > 0.10) t += 0.10 * Math.sign(up) * Math.sign(g[0] * -Math.sin(t) + g[1] * Math.cos(t) || 1) * -1;
      t += 0.07 * (H(s, this.streets.length) - 0.5);
      q = [q[0] + 10 * Math.cos(t), q[1] + 10 * Math.sin(t)];
      const i = R.cell(...q), st = R.stream(...q);
      if (R.sea[i] || R.slope[i]! > 0.26 + 0.2 * this.W.p.food.paddy || st && st.d < st.w / 2 + 5) break;
      const l = this.ix.at(...q).find(v => v.gone > year && inside(v.ring, ...q)); if (l) return false;
      if (this.greens.some(v => inside(v.ring, ...q))) return false;
      const w = net.near(q[0], q[1], v => v.year <= year), z = this.street(q[0], q[1], year);
      if (s > 25 && (w && w.d < 9 || z && z.d < 9)) {
        if (w && w.d < 9) { const a = w.w.pts[w.i - 1]!, b = w.w.pts[w.i]!; q = [a[0] + (b[0] - a[0]) * w.t, a[1] + (b[1] - a[1]) * w.t]; }
        pts.push(q); hit = true; break;
      }
      if (s > 35 && s < 120) for (const e of [-1, 1]) {
        const r: Point2 = [q[0] - Math.sin(t) * e * apart * 0.55, q[1] + Math.cos(t) * e * apart * 0.55];
        const o = this.street(...r, year), n = net.near(...r);
        if (o && o.d < 8 && o.line !== own || n && n.d < 8 && n.w.id !== own) return false;
      }
      pts.push(q); if (s > need) break;
    }
    if (length(pts) < (hit ? 30 : 60)) return false;
    this.lay(pts, width, year, place); return true;
  }
  private wall(k: number, year: number): void {
    const P = this.W.places[k]!, n = 40, r = new Array<number>(n).fill(0);
    for (const l of this.lots) if (l.place === k && l.gone > year) for (const q of l.ring) {
      const a = Math.atan2(q[1] - P.at[1], q[0] - P.at[0]), i = Math.floor((a / (2 * Math.PI) + 1) * n) % n, d = dist(q, P.at);
      if (d < 520) r[i] = Math.max(r[i]!, d);
    }
    for (let t = 0; t < 5; t++) for (let i = 0; i < n; i++) r[i] = Math.max(r[i]!, 0.93 * (r[(i + 1) % n]! + r[(i + n - 1) % n]!) / 2);
    const ring = r.map((d, i) => {
      const a = 2 * Math.PI * (i + 0.5) / n;
      for (let e = d + 16; e > 60; e -= 8) {
        const q: Point2 = [P.at[0] + e * Math.cos(a), P.at[1] + e * Math.sin(a)];
        if (!this.W.R.sea[this.W.R.cell(...q)]) return q;
      }
      return [P.at[0] + 60 * Math.cos(a), P.at[1] + 60 * Math.sin(a)] as Point2;
    });
    this.walls.push({ ring, year, gone: 1770, place: k });
  }
  worth(x: number, y: number, year: number): number {
    const W = this.W; let v = 0;
    for (const m of W.markets) {
      const n = W.bodies(m, year), d = dist(m.at, [x, y]);
      const reach = (90 + 6.5 * Math.sqrt(n)) * (year > 1950 ? 1.5 : year > 1870 ? 1.25 : 1);
      v = Math.max(v, Math.sqrt(n) / 6 * Math.exp(-d / reach));
    }
    return 1 + v;
  }
  spreadOut(year: number, step: number): void { spreadTown(this, year, step); }
  develop(p: Piece, e: Era, date: number, place: number, year: number): number { return developPiece(this, p, e, date, place, year); }
  block(b: Point2[], e: Era, date: number, place: number, year: number, half = e.street / 2): number { return developBlock(this, b, e, date, place, year, half); }
  renew(year: number, era: Era, least: number, share: number): void { renewTown(this, year, era, least, share); }
  yard(ring: Point2[], kind: 'shed' | 'port', year: number, place: number): void {
    this.yards.push({ ring, kind, year, place });
    if (kind === 'shed') this.block(ring, { ...ERAS.shed!, wide: 70, deep: 60 }, year, place, year, 16);
  }
  to(year: number): void {
    for (const y of [1000, 1100, 1200, 1300, 1500, 1700, 1790, 1850, 1900, 1950, 1980, 2020]) {
      if (y <= this.done || y > year) continue;
      const prev = this.done || 900, n0 = this.lots.length, m0 = this.streets.length;
      {
        const n = this.W.net.ways.length;
        if (y >= 1700) {
          const A = new Float32Array(this.W.R.h.length);
          for (const l of this.lots) if (l.use.startsWith('sacred')) for (let b = -60; b <= 60; b += 30) for (let a = -60; a <= 60; a += 30) {
            A[this.W.R.cell(l.c[0] + a, l.c[1] + b)] = 14;
          }
          this.W.avoid = A;
        }
        this.W.later(y);
        for (const w of this.W.net.ways.slice(n)) for (const p of resample(w.pts, 8)) {
          for (const l of this.ix.find([p[0] - w.width, p[1] - w.width, p[0] + w.width, p[1] + w.width])) {
            if (l.gone > w.year && (inside(l.ring, ...p) || l.ring.some((q, i) => toLine([q, l.ring[(i + 1) % l.ring.length]!], ...p).d < w.width / 2 + 1))) {
              l.gone = w.year;
            }
          }
        }
      }
      this.coast ??= new Coast(this, contour(Float32Array.from(this.W.R.h, (h, i) => this.W.R.sea[i] ? Math.min(-0.05, h) : Math.max(0.05, h)), 0));
      this.coast.to(y);
      if (y <= 1700) for (const p of this.W.places) this.old(p, y, this.W.bodies(p, y));
      else {
        for (const p of this.W.places) if (p.rank < 2) this.old(p, y, this.W.bodies(p, y));
        if (y >= 1980) {
          const top = 1 + Math.sqrt(this.W.bodies(this.W.chief, y)) / 6;
          this.renew(y, y > 2000 ? ERAS.tower! : ERAS.court!, top * (y > 2000 ? 0.42 : 0.12), y > 2000 ? 0.85 : 0.45);
          if (y > 2000) this.renew(y, ERAS.court!, top * 0.16, 0.4);
        }
        this.spreadOut(y, Math.min(60, y - prev));
      }
      const near = new Map<string, number>();
      for (const l of this.lots.slice(n0)) if (l.plan === 'row' && l.year === y && !l.use.startsWith('sacred')) {
        l.year = Math.round(prev + (y - prev) * H(l.id, 77)); near.set(l.way, Math.min(near.get(l.way) ?? 1e9, l.year));
      }
      for (const s of this.streets.slice(m0)) if (s.year === y && near.has(s.id)) {
        s.year = near.get(s.id)! - 1; for (const q of this.sx.items) if (q.it.line === s.line) q.it.year = s.year;
      }
      this.done = y;
    }
  }
}
export { CELL_WIDTH_M, type Way };
