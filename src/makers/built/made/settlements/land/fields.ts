// source: cloud/settlements d2f53bc62 settlements/fields.ts
import type { Habits, People } from '../../../../life/alien/town-plans/people.ts';
import { CELL_WIDTH_M, GRID_SIDE, type Region, WIDE, noise, sat, smooth } from './index.ts';
import { type Point2, Index, area, box, centre, cut, dist, faces, frame, inside, relax } from './geo.ts';
import type { Net } from './ways.ts';
import type { Place } from '../places.ts';
export type Cover =
  | 'corn' | 'spring' | 'fallow' | 'grass' | 'meadow' | 'pasture' | 'wood' | 'moor'
  | 'orchard' | 'garden' | 'root' | 'paddy' | 'terrace' | 'desert' | 'reclaimed' | 'park' | 'built';
export interface Piece {
  id: number; ring: Point2[]; parish: number; c: Point2; ha: number;
  kind: 'field' | 'meadow' | 'wood' | 'hill' | 'steps'; slope: number; dir: number; h: number; soil: number;
  far: number; closes: Piece[]; cleared: number; hedged: number; planned: boolean; built?: { year: number }; group: number;
}
const H = (a: number, b: number): number => {
  let h = Math.imul(a ^ 0x5bd1e995, 0x9e3779b1) ^ Math.imul(b + 77, 0x85ebca6b);
  h ^= h >>> 15; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};
export { H as hash };
export function contour(a: ArrayLike<number>, level: number, n = GRID_SIDE, dx = CELL_WIDTH_M, o = -WIDE): Point2[][] {
  const next = new Map<string, Point2[]>(), key = (p: Point2) => `${Math.round(p[0] * 20)},${Math.round(p[1] * 20)}`;
  const segs: [Point2, Point2][] = [], P = (i: number, j: number): Point2 => [o + (i + 0.5) * dx, o + (j + 0.5) * dx];
  const X = (i: number, j: number, k: number, l: number): Point2 => {
    const u = a[j * n + i]! - level, v = a[l * n + k]! - level, t = u / (u - v), p = P(i, j), q = P(k, l);
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  };
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const b = [a[j * n + i]! > level, a[j * n + i + 1]! > level, a[(j + 1) * n + i + 1]! > level, a[(j + 1) * n + i]! > level];
    if (b[0] === b[1] && b[1] === b[2] && b[2] === b[3]) continue;
    const e: Point2[] = [];
    if (b[0] !== b[1]) e.push(X(i, j, i + 1, j));
    if (b[1] !== b[2]) e.push(X(i + 1, j, i + 1, j + 1));
    if (b[2] !== b[3]) e.push(X(i + 1, j + 1, i, j + 1));
    if (b[3] !== b[0]) e.push(X(i, j + 1, i, j));
    for (let k = 0; k + 1 < e.length; k += 2) segs.push([e[k]!, e[k + 1]!]);
  }
  return join(segs, key, next);
}
function join(segs: [Point2, Point2][], key: (p: Point2) => string, _: unknown): Point2[][] {
  const at = new Map<string, number[]>();
  segs.forEach((s, i) => { for (const p of s) { const k = key(p), l = at.get(k); if (l) l.push(i); else at.set(k, [i]); } });
  const used = new Uint8Array(segs.length), out: Point2[][] = [];
  const go = (l: Point2[]) => {
    for (;;) {
      const e = l[l.length - 1]!, k = at.get(key(e))!; if (k.length !== 2) return;
      const i = k.find(q => !used[q]); if (i === undefined) return;
      used[i] = 1; const s = segs[i]!; l.push(key(s[0]) === key(e) ? s[1] : s[0]);
    }
  };
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue; used[i] = 1;
    const l = [segs[i]![0], segs[i]![1]]; go(l); l.reverse(); go(l); out.push(l);
  }
  return out;
}
export function bounds(of: Int32Array): Point2[][] {
  const segs: [Point2, Point2][] = [];
  for (let y = 1; y < GRID_SIDE; y++) for (let x = 1; x < GRID_SIDE; x++) {
    const a = of[y * GRID_SIDE + x]!, p: Point2 = [x * CELL_WIDTH_M - WIDE, y * CELL_WIDTH_M - WIDE];
    if (a !== of[y * GRID_SIDE + x - 1]!) segs.push([p, [p[0], p[1] + CELL_WIDTH_M]]);
    if (a !== of[(y - 1) * GRID_SIDE + x]!) segs.push([p, [p[0] + CELL_WIDTH_M, p[1]]]);
  }
  return join(segs, p => `${Math.round(p[0])},${Math.round(p[1])}`, 0).filter(l => l.length > 4).map(l => relax(l, 14));
}
export class Fields {
  food?: People['food']; dry = false; steps = false;
  R: Region; pieces: Piece[] = []; ix = new Index<Piece>(250); private seq = 0; seed: number; hab: Habits;
  constructor(R: Region, net: Net, places: Place[], of: Int32Array, hab: Habits, late: (parish: number) => number, food?: People['food']) {
    this.food = food; this.dry = R.set.climate.rain < 0.4; this.steps = (food?.paddy ?? 0) > 0.25;
    this.R = R; this.seed = R.set.seed; this.hab = hab;
    const sea = new Float32Array(GRID_SIDE * GRID_SIDE);
    for (let i = 0; i < GRID_SIDE * GRID_SIDE; i++) sea[i] = R.sea[i] ? Math.min(-0.05, R.h[i]!) : Math.max(0.05, R.h[i]!);
    const e = WIDE - 40;
    const lines: Point2[][] = [
      [[-e, -e], [e, -e], [e, e], [-e, e], [-e, -e]],
      ...contour(sea, 0).filter(l => l.length > 8),
      ...bounds(of),
      ...net.ways.filter(w => w.kind !== 'path').map(w => w.pts),
      ...R.streams.map(s => s.pts),
    ];
    const F = faces(lines, 1.5);
    for (const r of F) {
      const c = this.mid(r);
      if (!c || R.sea[R.cell(...c)] && (area(r) > 2e5 || this.wet(r) > 0.6) || area(r) < 700) continue;
      const par = of[R.cell(...c)]!, v = places[par], town = v ? late(par) : 1900;
      this.share(r, par, v ? v.at : null, town);
    }
    for (const p of this.pieces) this.ix.add(box(p.ring), p);
  }
  private wet(r: Point2[]): number { let w = 0; for (const p of r) if (this.R.sea[this.R.cell(...p)]) w++; return w / r.length; }
  mid(r: Point2[]): Point2 | null {
    const c = centre(r); if (inside(r, ...c)) return c;
    const b = box(r);
    for (let k = 1; k < 60; k++) {
      const p: Point2 = [b[0] + (b[2] - b[0]) * H(k, 1), b[1] + (b[3] - b[1]) * H(k, 2)];
      if (inside(r, ...p)) return p;
    }
    return null;
  }
  private share(ring: Point2[], par: number, v: Point2 | null, hedged: number): void {
    const R = this.R, S = this.seed;
    const todo: { r: Point2[]; g: number }[] = [{ r: ring, g: this.seq + 1 }];
    while (todo.length) {
      const { r, g } = todo.pop()!, a = area(r) / 1e4, c = this.mid(r);
      if (!c || a < 0.04 || R.sea[R.cell(...c)] && R.h[R.cell(...c)]! < -0.4) continue;
      const i = R.cell(...c), sl = R.get(R.slope, ...c), h = R.h[i]!, so = R.soil[i]!, ov = R.over[i]!;
      const far = v ? dist(c, v) : 5000, hill = h > 300 || so < 0.10 || sl > 0.42;
      const wood = !hill && (sl > 0.24
        || noise(c[0] / 1300, c[1] / 1300, 4, S + 60) + 0.35 * noise(c[0] / 420, c[1] / 420, 6, S + 61)
          + smooth(700, 2400, far) * 1.1 - so * 0.75 > 0.72);
      const wet = !hill && ov < 1.7 && sl < 0.05;
      const want = hill ? 34 : wood ? 14 : wet ? 4.5 : 6.5 * (0.6 + 0.8 * H(this.seq, 5)) * (far < 350 ? 0.35 : 1);
      if (a > want * 1.45) { const q = this.part(r, a, sl); if (q) { todo.push({ r: q[0], g }, { r: q[1], g }); continue; } }
      const f = frame(r), gx = R.get(R.gx, ...c), gy = R.get(R.gy, ...c);
      const dir = sl > 0.12 ? Math.atan2(gx, -gy) : Math.atan2(f.d[1], f.d[0]);
      const kind = this.dry
        ? (ov < 3.2 + 2.2 * noise(c[0] / 500, c[1] / 500, 6, S + 63) && sl < 0.10 && so > 0.05 ? 'field' : 'hill')
        : this.steps && far < 1700 && sl < 0.62 && (sl > 0.03 || ov < 6) && !(noise(c[0] / 330, c[1] / 330, 4, S + 62) > 0.75) ? 'steps'
          : this.steps ? 'wood' : hill ? 'hill' : wood ? 'wood' : wet ? 'meadow' : 'field';
      const planned = hedged > 1700, id = ++this.seq;
      const p: Piece = {
        id, ring: r, parish: par, c, ha: a, kind, slope: sl, dir, h, soil: so, far, closes: [],
        cleared: kind === 'wood' && !this.steps ? (H(id, 9) < 0.45 ? 1500 + 380 * H(id, 10) : 9999) : kind === 'wood' ? 9999 : 0,
        hedged: this.dry && kind === 'field' ? 0 : kind === 'steps' ? 0 : kind === 'hill' ? 9999 : kind === 'wood' ? 0 : far < 380 ? 900 : hedged + 25 * (H(id, 3) - 0.5),
        planned, group: g,
      };
      if (kind !== 'hill' && kind !== 'steps' && a > (this.dry ? 0.7 : 2.4)) {
        const l: Point2[][] = [r];
        while (l.length) {
          const q = l.pop()!, b = area(q) / 1e4;
          if (b > (this.dry ? 0.45 : planned ? 4.2 : 2.6) * (0.6 + 0.9 * H(this.seq + l.length, 8))) {
            const s = this.part(q, b, sl, planned); if (s) { l.push(...s); continue; }
          }
          const m = this.mid(q); if (m) p.closes.push({ ...p, id: ++this.seq, ring: q, c: m, ha: b, closes: [] });
        }
        if (p.closes.length < 2) p.closes = [];
      }
      this.pieces.push(p);
    }
  }
  private part(r: Point2[], ha: number, sl: number, ruler = false): [Point2[], Point2[]] | null {
    const f = frame(r), id = this.seq++, R = this.R, c = f.c, gx = R.get(R.gx, ...c), gy = R.get(R.gy, ...c), g = Math.atan2(gy, gx);
    let t = Math.atan2(f.d[1], f.d[0]) + Math.PI / 2;
    const s = sat((sl - 0.05) / 0.12);
    const q = [g, g + Math.PI / 2].map(v => {
      let d = (v - t) % Math.PI; if (d > Math.PI / 2) d -= Math.PI; if (d < -Math.PI / 2) d += Math.PI; return d;
    }).sort((a, b) => Math.abs(a) - Math.abs(b))[0]!;
    t += q * s * 0.8 + (ruler ? 0.04 : 0.16) * (H(id, 1) - 0.5) * 2;
    const off = (H(id, 2) - 0.5) * 0.5 * f.a, p: Point2 = [c[0] + f.d[0] * off, c[1] + f.d[1] * off];
    const k = ruler ? 0 : 0.035 * this.hab.curl * (H(id, 4) < 0.5 ? -1 : 1), z = id * 0.37;
    void ha;
    const x = cut(r, p, [Math.cos(t), Math.sin(t)],
      ruler ? undefined : (u, L) => Math.sin(Math.PI * u) * Math.min(14, L * 0.05) * noise(u * L / 60, z, 1, 5) + k * L * Math.sin(2 * Math.PI * u));
    return x ? [x.a, x.b] : null;
  }
  at(x: number, y: number): Piece | null {
    let b: Piece | null = null;
    for (const p of this.ix.at(x, y)) if ((!b || p.ha < b.ha) && inside(p.ring, x, y)) b = p;
    return b;
  }
  held(p: Piece, year: number, x: number, y: number): Piece {
    if (p.closes.length && year >= p.hedged && !(year > 1960 && this.merged(p))) {
      for (const c of p.closes) if (inside(c.ring, x, y)) return c;
    }
    return p;
  }
  merged(p: Piece): boolean { return p.kind === 'field' && p.slope < 0.07 && p.soil > 0.5 && H(p.id, 21) < 0.6; }
  cover(p: Piece, year: number, top: Piece = p): Cover {
    const u = H(p.id, 30 + Math.floor(year / 5)), k = p.kind;
    if (k === 'hill') return this.dry ? 'desert' : 'moor';
    if (k === 'steps') return u < 0.86 ? 'paddy' : 'garden';
    if (this.dry) return u < 0.32 ? 'orchard' : u < 0.5 ? 'garden' : u < 0.72 ? 'corn' : u < 0.86 ? 'grass' : 'fallow';
    if (k === 'wood' && year < p.cleared) return 'wood';
    if (k === 'meadow') return year > 1700 && u < 0.35 ? 'pasture' : 'meadow';
    if (p.far < 420 && p.ha < 1.6 && u < 0.4 && year > 1200) return u < 0.22 ? 'orchard' : 'garden';
    if (year < top.hedged) { const f = top.group % 3, n = (f + Math.floor(year)) % 3; return n === 0 ? 'corn' : n === 1 ? 'spring' : 'fallow'; }
    const plough = sat((0.35 + 0.6 * p.soil - 1.6 * p.slope) * (year > 1880 ? 0.8 : 1));
    return u < plough * 0.45 ? 'corn' : u < plough * 0.62 ? 'spring' : u < plough * 0.8 ? 'root' : u < plough ? 'grass' : 'pasture';
  }
}
export const sway = (t: number): number => Math.sin(2 * Math.PI * (t - 0.5)) * 0.035;
export function strips(p: Piece): Point2[][] {
  const c = Math.cos(p.dir), s = Math.sin(p.dir), n: Point2 = [-s, c], w = 7.5 + 3.5 * H(p.id, 60), o: Point2[][] = [];
  let v0 = 1e9, v1 = -1e9, u0 = 1e9, u1 = -1e9;
  for (const q of p.ring) {
    const v = (q[0] - p.c[0]) * n[0] + (q[1] - p.c[1]) * n[1], u = (q[0] - p.c[0]) * c + (q[1] - p.c[1]) * s;
    v0 = Math.min(v0, v); v1 = Math.max(v1, v); u0 = Math.min(u0, u); u1 = Math.max(u1, u);
  }
  const L = u1 - u0;
  for (let v = v0 + w; v < v1; v += w) {
    let run: Point2[] = [];
    for (let k = 0; k <= 24; k++) {
      const u = u0 + L * k / 24, z = v + sway(k / 24) * L, q: Point2 = [p.c[0] + c * u + n[0] * z, p.c[1] + s * u + n[1] * z];
      if (inside(p.ring, ...q)) run.push(q); else { if (run.length > 1) o.push(run); run = []; }
    }
    if (run.length > 1) o.push(run);
  }
  return o;
}
