import { BoundedMap } from '../../../core/memory/cache';
import { type Vector3, len, sub, type Turn, mul, into, dot, along, outOf, aside } from './geometry/vec';
import type { Stuff } from '../../../core/physics/matter/types';
import { type Shape, boundOf, type Cone, gap, out, type Kind, gapLine } from './geometry/shapes';
import { boxed, backOf, crossed } from './geometry/bodies';
import { type Relief, Ground, gapTriangle, off, NOT_MADE, ROCK, type Matter } from './ground/triangles';
import type { Metres } from '../../../core/units';
import { cellsOf } from './cells';
import { ballEntry } from './ground/contact';
import type { Put } from '../../run/things/solid';
export type { Put } from '../../run/things/solid';

export interface Body { r: number; tall: number; up: Vector3; massKg?: number }
export interface Touch {
    t: number; at: Vector3;
    n: Vector3;
  what: string; grip?: number; stuff?: Stuff;
  land?: true;
    mover?: string;
}

export interface Strewn {
    cellM: number;
  tall: number; wide: number;
  in(face: number, n: number, i: number, j: number): readonly Shape[];
}
export interface Group { name: string; c: Vector3; r: number; shapes: readonly Shape[] }
export const group = (name: string, shapes: readonly Shape[]): Group => {
  const b = shapes.map(boundOf), n = b.length || 1, c: Vector3 = [0, 0, 0];
  for (const x of b) for (let k = 0; k < 3; k++) c[k]! += x.c[k]! / n;
  return { name, c, r: Math.max(0, ...b.map(x => len(sub(x.c, c)) + x.r)), shapes };
};
export interface Mover { address: string; r: number; shapes: readonly Shape[]; pose(step: number): { at: Vector3; turn: Turn } }
export interface Cave { c: Vector3; r: number; hollows: readonly Cone[]; what?: string; stuff?: Stuff }

export interface Contents { relief: Relief; strewn?: readonly Strewn[]; groups?: readonly Group[]; movers?: readonly Mover[]; caves?: readonly Cave[] }

export const SKIN: Metres = 0.001;
// source: OURS, ground further off than this from a body in a hollow is open
const GROUND_REACH_M = 1.5;
interface About { readonly t: number[]; readonly balls: readonly number[]; nearest: number }
const NEAR_M = 4;
export const FAR_COUNT = 512, NEAR_COUNT = 64;
export const TOO_LONG = 'too long a way', UNMADE = 'not made yet';

interface Cell { shapes: readonly Shape[]; c: Vector3[]; r: number[] }
const cellOf = (shapes: readonly Shape[]): Cell => { const b = shapes.map(boundOf); return { shapes, c: b.map(x => x.c), r: b.map(x => x.r) }; };

export class Space {
  readonly ground: Ground;
  private readonly groups: (Group & { cell: Cell })[];
  private readonly movers: (Mover & { cell: Cell })[];
  private poses: { at: Vector3; turn: Turn }[] = [];
  private readonly rules: { rule: Strewn; n: number; cells: BoundedMap<number, Cell> }[];
  private readonly tall: number; private readonly bare: boolean;
  readonly count = { balls: 0, pieces: 0, triangles: 0, shapes: 0 };
  step = 0; tops = 0;

  puts: readonly Put[] = [];

  constructor(readonly contents: Contents, ground = new Ground(contents.relief)) {
    this.ground = ground;
    this.groups = (contents.groups ?? []).map(g => ({ ...g, cell: cellOf(g.shapes) }));
    this.movers = [...contents.movers ?? []].sort((a, b) => a.address < b.address ? -1 : 1).map(m => ({ address: m.address, r: m.r, shapes: m.shapes, pose: s => m.pose(s), cell: cellOf(m.shapes) }));
    this.rules = (contents.strewn ?? []).map(rule => { let n = 1;
    while (Math.PI / 2 * contents.relief.radiusM / (2 * n) >= rule.cellM) n *= 2;
    return { rule, n, cells: new BoundedMap(4096) }; });
    this.tall = Math.max(0, ...this.rules.map(r => r.rule.tall)); this.bare = !this.rules.length;
    this.at(0);
  }
  at(step: number): void { this.step = step; this.poses = this.movers.map(m => m.pose(step)); }
  pose(address: string, step: number) {
    const mover = this.movers.find(m => m.address === address) ?? this.puts.find(part => part.mover?.address === address)?.mover;
    return mover?.pose(step);
  }

  private strewnIn(k: number, face: number, i: number, j: number): Cell {
    const { rule, n, cells } = this.rules[k]!, key = (face * n + j) * n + i;
    const old = cells.peek(key);
    if (old) return old;
    const made = cellOf(rule.in(face, n, i, j));
    cells.set(key, made);
    return made;
  }
  private strewnNear(k: number, d: Vector3, reach: number, each: (c: Cell) => void): void {
    const { rule, n } = this.rules[k]!;
    cellsOf(d, (reach + rule.wide) * 1.05, this.contents.relief.radiusM, n, (face, i, j) => each(this.strewnIn(k, face, i, j)));
  }

  clear(p: Vector3): number {
    this.count.balls++;
    const { relief } = this.contents, R = relief.radiusM, l = len(p), alt = l - R;
    let c = alt - relief.most - this.tall;
    if (c < 0.5 * alt) {
      const d = l > 0 ? mul(p, 1 / l) : [0, 0, 1] as Vector3, hollow = this.caveAt(p);
      const g = Math.max(hollow ?? -Infinity, this.over(p, d, alt, 0));
      if (this.bare) c = Math.max(c, g);
      else {
        const with_ = Math.max(c, this.over(p, d, alt, this.tall));
        c = with_ > NEAR_M ? with_ : Math.max(with_, Math.min(g, this.among(p, d)));
      }
    }
    for (const g of this.groups) { const f = len(sub(p, g.c)) - g.r; if (f < c) c = Math.min(c, Math.max(f, this.inCell(g.cell, p, c))); }
    for (const g of this.puts) {
      const f = len(sub(p, g.at)) - g.r;
      if (f < c) {
        let n = Math.min(Math.max(c, 0), 1.5 * NEAR_M);
        this.put(g, p, n, (t, o) => { n = Math.min(n, gapTriangle(t, o, p, UP, 0, true)); }, s => { n = Math.min(n, gap(s, p)); });
        c = Math.min(c, Math.max(f, n));
      }
    }
    for (let k = 0; k < this.movers.length; k++) {
      const m = this.movers[k]!, q = this.poses[k]!, f = len(sub(p, q.at)) - m.r;
      if (f < c) c = Math.min(c, Math.max(f, this.inCell(m.cell, into(q.turn, sub(p, q.at)), c)));
    }
    return c;
  }
  private over(p: Vector3, d: Vector3, alt: number, more: number): number {
    const { relief } = this.contents, R = relief.radiusM, high = (reach: number) => { this.tops++; return alt - more - relief.top(d, reach); };
    let c = alt - relief.most - more;
    if (alt - more <= relief.least) return c;
    let r = Math.min(high(0), len(p));
    if (r <= c) return c;
    r = 0.6 * r;
    for (let n = 0; n < 5 && r > c && r > 1; n++) {
      const free = Math.min(r, high(1.05 * r * Math.max(R / len(p), 1)));
      if (free > c) c = free;
      if (free > 0.4 * r) break;
      r = Math.max(free, 0.35 * r);
    }
    return c;
  }
  private inCell(cell: Cell, p: Vector3, most: number): number {
    let c = most;
    for (let k = 0; k < cell.r.length; k++) { const f = len(sub(p, cell.c[k]!)) - cell.r[k]!;
    if (f < c) { this.count.shapes++;
    c = Math.min(c, Math.max(f, gap(cell.shapes[k]!, p))); } }
    return c;
  }
  private among(p: Vector3, d: Vector3): number {
    let c = 16;
    for (let k = 0; k < this.rules.length; k++) this.strewnNear(k, d, 16, cell => { c = Math.min(c, this.inCell(cell, p, c)); });
    return c;
  }

  private caveAt(p: Vector3): number | undefined { const caves = this.cavesNear(p, 0); return caves.length ? this.free(caves, p) : undefined; }
  private cavesNear(p: Vector3, near: number): readonly Cave[] { return this.contents.caves?.filter(v => len(sub(p, v.c)) < v.r + near) ?? NO_CAVES; }
  private lastWall?: Cave;
  private free(caves: readonly Cave[], p: Vector3, about = this.groundAbout(p, 0)): number {
    let best = -Infinity, x = 0, y = 0, z = 1;
    for (const v of caves) for (const h of v.hollows) { const f = -gap(h, p); if (f > best) { best = f; x = -out[0]; y = -out[1]; z = -out[2]; this.lastWall = v; } }
    const l = len(p), under = l - this.contents.relief.radiusM < this.ground.height(mul(p, 1 / l));
    if (!(under && best > 0)) { const g = this.overGround(p, mul(p, 1 / l), under, about); if (g > best) { this.lastWall = undefined; return g; } }
    out[0] = x; out[1] = y; out[2] = z;
    return best;
  }
  private readonly nearby: number[] = [];
  // source: OURS, all ground within reach of a way of this length from its middle, asked for once however often the way is looked at; each triangle with the ball about it, so that one further off than the nearest is passed over
  private groundAbout(mid: Vector3, wayM: Metres): About {
    const t: number[] = [], balls: number[] = [];
    this.ground.triangles(mid, GROUND_REACH_M + wayM / 2, t); this.count.triangles += t.length / 9;
    for (let o = 0; o < t.length; o += 9) {
      const x = (t[o]! + t[o + 3]! + t[o + 6]!) / 3, y = (t[o + 1]! + t[o + 4]! + t[o + 7]!) / 3, z = (t[o + 2]! + t[o + 5]! + t[o + 8]!) / 3;
      let r2 = 0;
      for (let k = o; k < o + 9; k += 3) r2 = Math.max(r2, (t[k]! - x) ** 2 + (t[k + 1]! - y) ** 2 + (t[k + 2]! - z) ** 2);
      balls.push(x, y, z, Math.sqrt(r2));
    }
    return { t, balls, nearest: 0 };
  }
  private overGround(p: Vector3, d: Vector3, under: boolean, about: About): number {
    const { t, balls } = about;
    let c = GROUND_REACH_M, found = -1; out[0] = d[0]; out[1] = d[1]; out[2] = d[2];
    const last = t.length ? Math.abs(gapTriangle(t, 9 * about.nearest, p, d, 0)) : 0;
    for (let n = 0, o = 0; o < t.length; n++, o += 9) {
      const x = p[0] - balls[4 * n]!, y = p[1] - balls[4 * n + 1]!, z = p[2] - balls[4 * n + 2]!, far = Math.min(c, last) + balls[4 * n + 3]! + SKIN;
      if (x * x + y * y + z * z > far * far) continue;
      const f = Math.abs(gapTriangle(t, o, p, d, 0));
      if (f < c) { c = f; found = n; const s = f > 1e-9 && under && dot(off, d) < 0 ? -1 : 1; out[0] = off[0] * s; out[1] = off[1] * s; out[2] = off[2] * s; }
    }
    if (found >= 0) about.nearest = found;
    return under ? -c : c;
  }

  nearest(
    p: Vector3,
    body: Body,
    reach: number,
    each?: (gap: number, n: Vector3, kind: Kind, mover?: string) => void
  ): { gap: number; n: Vector3; what: string; grip?: number; mover?: string } | undefined {
    let best: ReturnType<Space['nearest']>;
    const is = (g: number, n: Vector3, kind: Kind, mover?: string) => {
      if (g > reach) return;
      each?.(g, [...n], kind, mover);
      if (!best || g < best.gap) best = { gap: g, n: [...n], what: kind.what, grip: kind.grip, mover };
    };
    const mid = along(p, body.up, body.tall / 2), wide = body.r + body.tall / 2 + reach, l = len(mid), d = mul(mid, 1 / l), alt = l - this.contents.relief.radiusM;
    if (alt - wide < this.contents.relief.most) {
      const caves = this.cavesNear(mid, wide);
      if (caves.length) for (const q of balls(p, body)) is(this.free(caves, q) - body.r, out, GROUND);
      else {
        const t = this.nearby; t.length = 0; this.ground.triangles(mid, wide, t); this.count.triangles += t.length / 9;
        const foot = len(p), fd = mul(p, 1 / foot), deep = foot - this.contents.relief.radiusM - this.ground.height(fd);
        if (deep < 0) is(deep * dot(this.ground.faces(fd), fd) - body.r, this.ground.faces(fd), GROUND);
        else for (let o = 0; o < t.length; o += 9) is(gapTriangle(t, o, p, body.up, body.tall) - body.r, off, GROUND);
      }
      for (let k = 0; k < this.rules.length; k++) this.strewnNear(k, d, wide, cell => this.those(cell, mid, wide, s => is(gapLine(s, p, body.up, body.tall) - body.r, out, s)));
    }
    for (const g of this.groups) if (len(sub(mid, g.c)) < g.r + wide) this.those(g.cell, mid, wide, s => is(gapLine(s, p, body.up, body.tall) - body.r, out, s));
    for (const g of this.puts) if (len(sub(mid, g.at)) < g.r + wide) this.put(
      g,
      mid,
      wide,
      (t, o) => is(gapTriangle(t, o, p, body.up, body.tall, true) - body.r, off, g, g.mover?.address),
      s => is(gapLine(s, p, body.up, body.tall) - body.r, out, g, g.mover?.address)
    );
    this.movers.forEach((m, k) => { const q = this.poses[k]!; if (len(sub(mid, q.at)) >= m.r + wide) return;
      const P = into(q.turn, sub(p, q.at)), U = into(q.turn, body.up);
      this.those(m.cell, along(P, U, body.tall / 2), wide, s => { const g = gapLine(s, P, U, body.tall) - body.r; is(g, outOf(q.turn, out), s, m.address); }); });
    return best;
  }
  private put(g: Put, p: Vector3, reach: number, sheet: (t: ArrayLike<number>, o: number) => void, cone: (s: Cone) => void): void {
    const m = g.rows,
      on = (v: ArrayLike<number>, o: number): Vector3 => {
        const x = v[o]!, y = v[o + 1]!, z = v[o + 2]!;
        return [g.at[0] + m[0][0] * x + m[1][0] * y + m[2][0] * z, g.at[1] + m[0][1] * x + m[1][1] * y + m[2][1] * z, g.at[2] + m[0][2] * x + m[1][2] * y + m[2][2] * z];
      };
    const t = this.sheet;
    boxed(g.bodies, g.part, m, sub(p, g.at), reach, (f, o) => {
      const a = on(g.bodies.p, 3 * f[o]!), b = on(g.bodies.p, 3 * f[o + 1]!), c = on(g.bodies.p, 3 * f[o + 2]!);
      for (let k = 0; k < 3; k++) { t[k] = a[k]!;
      t[3 + k] = b[k]!;
      t[6 + k] = c[k]!;
      if (Math.min(a[k]!, b[k]!, c[k]!) > p[k]! + reach || Math.max(a[k]!, b[k]!, c[k]!) < p[k]! - reach) return; }
      this.count.triangles++; sheet(t, 0);
    });
    const c = g.bodies.cones; if (!c) return;
    const size = Math.max(len(m[0]), len(m[1]), len(m[2]));
    for (let o = 0; o < c.length; o += 8) {
      const s: Cone = { form: 'cone', what: g.what, a: on(c, o), b: on(c, o + 3), ra: size * c[o + 6]!, rb: size * c[o + 7]! };
      if (gap(s, p) < reach) { this.count.shapes++; cone(s); }
    }
  }
  private readonly sheet = new Float64Array(9);
  private those(cell: Cell, p: Vector3, reach: number, each: (s: Shape) => void): void {
    for (let k = 0; k < cell.r.length; k++) {
      const c = cell.c[k]!, x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2], r = cell.r[k]! + reach;
      if (x * x + y * y + z * z < r * r && gap(cell.shapes[k]!, p) < reach) { this.count.shapes++; each(cell.shapes[k]!); }
    }
  }

  sweep(p: Vector3, way: Vector3, body: Body): Touch | undefined {
    const L = len(way);
    if (!(L > 0)) return undefined;
    const u = mul(way, 1 / L), size = body.r + body.tall, outer = this.outer() + size;
    let s = 0, end = L, at = p;
    if (len(p) > outer) {
      const b = -dot(p, u), m = along(p, u, b), h2 = outer * outer - dot(m, m);
      if (b < 0 || h2 <= 0) return undefined;
      const h = Math.sqrt(h2);
      s = b - h; if (s >= L) return undefined;
      s = Math.max(s, 0); at = along(m, u, -h); if (s === 0) at = p;
      end = Math.min(L, b + h);
    }
    if (end - s <= 0.5) { this.count.pieces++;
    const hit = this.piece(at, u, end - s, body);
    return hit && { ...hit, t: Math.min((s + hit.t) / L, 1), at: along(at, u, hit.t) }; }
    let balls_ = 0, pieces = 0;
    for (;;) {
      const rest = end - s;
      if (!(rest > 0)) return undefined;
      if (balls_ >= FAR_COUNT || pieces >= NEAR_COUNT) return { t: s / L, at, n: mul(u, -1), what: TOO_LONG };
      balls_++;
      const c = this.clear(at) - size;
      if (c > rest) return undefined;
      if (c > NEAR_M) { s += c * 0.999; at = along(at, u, c * 0.999); if (len(at) > outer && dot(at, u) > 0) return undefined; continue; }
      const piece = Math.min(rest, NEAR_M);
      pieces++; this.count.pieces++;
      const hit = this.piece(at, u, piece, body);
      if (hit) return { ...hit, t: Math.min((s + hit.t) / L, 1), at: along(at, u, hit.t) };
      if (piece === rest) return undefined;
      s += piece; at = along(at, u, piece);
    }
  }
  private outer(): number {
    let r = this.contents.relief.radiusM + this.contents.relief.most + this.tall;
    for (const g of this.groups) r = Math.max(r, len(g.c) + g.r);
    for (const g of this.puts) r = Math.max(r, len(g.at) + g.r);
    for (let k = 0; k < this.movers.length; k++) r = Math.max(r, len(this.poses[k]!.at) + this.movers[k]!.r);
    return r;
  }

  private piece(p: Vector3, u: Vector3, L: number, body: Body): Touch | undefined {
    const { count } = this, wide = L / 2 + body.r + body.tall / 2 + SKIN, mid = along(along(p, u, L / 2), body.up, body.tall / 2), l = len(mid), d = mul(mid, 1 / l);
    let first = L, best: Touch | undefined;
    const take = (t: number, n: Vector3, { what, grip, stuff }: Kind, more?: Pick<Touch, 'mover' | 'land'>) => {
      if (t < first || !best && t <= first) { first = t; best = { t, at: p, n: [...n], what, grip, stuff, ...more }; }
    };
    if (l - this.contents.relief.radiusM - wide < this.contents.relief.most) {
      if (this.contents.relief.uncertainM?.(d) === NOT_MADE) return { t: 0, at: p, n: d, what: UNMADE };
      const caves = this.cavesNear(mid, wide);
      if (caves.length) { const h = this.through(caves, p, u, L, body); if (h) take(h.t, h.n, { what: h.wall?.what ?? GROUND.what, stuff: h.wall?.stuff }, LAND); }
      else {
        const t = this.nearby; t.length = 0;
        const tilt = body.tall > 0 ? 0.5 * len(along(body.up, d, -dot(body.up, d))) * body.tall + 0.1 : 0;
        this.ground.triangles(mid, wide, t, { from: along(p, body.up, body.tall / 2), way: mul(u, L), wide: body.r + tilt + SKIN }); count.triangles += t.length / 9;
        for (let o = 0; o < t.length; o += 9) { const h = stop(q => gapTriangle(t, o, q, body.up, body.tall), off, p, u, first, body.r);
        if (h !== undefined) take(h, off, GROUND, LAND); }
      }
      for (let k = 0; k < this.rules.length; k++) this.strewnNear(
        k,
        d,
        wide,
        cell => this.those(cell, mid, wide, s => { const h = stop(q => gapLine(s, q, body.up, body.tall), out, p, u, first, body.r);
        if (h !== undefined) take(h, out, s); })
      );
    }
    for (const g of this.groups) if (len(sub(mid, g.c)) < g.r + wide) this.those(
      g.cell,
      mid,
      wide,
      s => { const h = stop(q => gapLine(s, q, body.up, body.tall), out, p, u, first, body.r); if (h !== undefined) take(h, out, s); }
    );
    for (const g of this.puts) if (len(sub(mid, g.at)) < g.r + wide) this.put(
      g,
      mid,
      wide,
      (t, o) => { const h = stop(q => gapTriangle(t, o, q, body.up, body.tall, true), off, p, u, first, body.r); if (h !== undefined) take(h, off, g, g.mover && { mover: g.mover.address }); },
      s => { const h = stop(q => gapLine(s, q, body.up, body.tall), out, p, u, first, body.r); if (h !== undefined) take(h, out, g, g.mover && { mover: g.mover.address }); }
    );
    this.movers.forEach((m, k) => { const q = this.poses[k]!; if (len(sub(mid, q.at)) >= m.r + wide) return;
      const P = into(q.turn, sub(p, q.at)), U = into(q.turn, u), up = into(q.turn, body.up);
      this.those(
        m.cell,
        along(along(P, U, L / 2), up, body.tall / 2),
        wide,
        s => { const h = stop(x => gapLine(s, x, up, body.tall), out, P, U, first, body.r); if (h !== undefined) take(h, outOf(q.turn, out), s, { mover: m.address }); }
      ); });
    return best;
  }
  private through(caves: readonly Cave[], p: Vector3, u: Vector3, L: number, body: Body): { t: number; n: Vector3; wall?: Cave } | undefined {
    let first: { t: number; n: Vector3; wall?: Cave } | undefined;
    // source: OURS, each ball of the body goes its own way, so that one in the open is not looked at again at every small step of one that slides along a wall
    for (const b of balls(p, body)) {
      const about = this.groundAbout(along(b, u, L / 2), L);
      for (let n = 0, t = 0; t < (first?.t ?? L); n++) {
        const f = this.free(caves, along(b, u, t), about) - body.r - SKIN;
        if (f <= 1e-4 && dot(out, u) < -1e-9 || n === 2047) { first = { t, n: [...out], wall: this.lastWall }; break; }
        t += Math.max(f, 0.002);
      }
    }
    return first;
  }

  pushed(p: Vector3, body: Body, riding?: string): Vector3 {
    if (!this.step || !this.movers.length) return p;
    let to = p;
    this.movers.forEach((m, k) => {
      const b = this.poses[k]!; if (m.address === riding) return;
      const a = m.pose(this.step - 1), size = m.r + body.r + body.tall;
      if (Math.min(len(sub(to, a.at)), len(sub(to, b.at))) > size + len(sub(a.at, b.at))) return;
      const P = into(a.turn, sub(to, a.at)), Q = into(b.turn, sub(to, b.at)), way = sub(Q, P), L = len(way), up = into(b.turn, body.up);
      if (!(L > 1e-9)) return;
      const w = mul(way, 1 / L); let first = L, hit = false;
      for (const s of m.shapes) { const t = stop(x => gapLine(s, x, up, body.tall), out, P, w, first, body.r); if (t !== undefined) { first = t; hit = true; } }
      if (hit) to = along(b.at, outOf(b.turn, along(P, w, first)), 1);
    });
    return to;
  }

  within(p: Vector3): boolean {
    const up = mul(p, 1 / len(p)), side = aside(up), ways = [up, along(mul(side, 0.8), up, 0.6), along(mul(side, -0.8), up, 0.6)];
    return this.puts.some(g => {
      if (len(sub(p, g.at)) >= g.r) return false;
      const { q, D } = backOf(g.rows);
      if (!D) return false;
      const own = (v: Vector3): Vector3 => [dot(q[0], v) / D, dot(q[1], v) / D, dot(q[2], v) / D], o = own(sub(p, g.at));
      return ways.every(w => crossed(g.bodies, g.part, o, own(w)) % 2 === 1);
    });
  }
  clearanceM(p: Vector3): number {
    const bound = this.clear(p);
    if (bound >= NEAR_M) return bound;
    return this.nearest(p, NO_WIDTH, NEAR_M)?.gap ?? NEAR_M;
  }
  matterAt({ at, n, land, what, grip = ROCK.hold }: Touch, r = 0): Matter {
    if (!land) return { what, hold: grip, slide: 0.6 * grip };
    const on = along(at, n, -r), l = len(on); return this.ground.matter(mul(on, 1 / l), l - this.contents.relief.radiusM);
  }
  fits(p: Vector3, body: Body): boolean { if (this.puts.length && this.within(along(p, body.up, body.tall))) return false;
  const n = this.nearest(p, body, 0);
  return !n || n.gap > -SKIN; }
}
const GROUND: Kind = { what: 'ground' }, LAND = { land: true } as const, UP: Vector3 = [0, 0, 1], NO_CAVES: readonly Cave[] = [];
export const NO_WIDTH: Body = { r: 0, tall: 0, up: UP };
function balls(p: Vector3, body: Body): Vector3[] {
  const n = body.tall > 0 ? Math.ceil(body.tall / (0.7 * body.r)) : 0;
  return Array.from({ length: n + 1 }, (_, k) => along(p, body.up, n ? body.tall * k / n : 0));
}

function stop(gapAt: (p: Vector3) => number, way: Vector3, p: Vector3, u: Vector3, L: number, r: number): number | undefined {
  let t = 0;
  for (let n = 0; n < 40; n++) {
    const g = gapAt(n ? along(p, u, t) : p) - r - SKIN, v = way[0] * u[0] + way[1] * u[1] + way[2] * u[2];
    if (v > -1e-9) return undefined;
    if (g <= 1e-6) return t;
    t += g / -v;
    if (t > L) return undefined;
  }
  return t;
}

export function sweepBall(radius: number, p: Vector3, way: Vector3): { at: Vector3; n: Vector3 } | undefined {
  const hit = ballEntry(radius, p, way);
  return hit && { at: mul(hit.normal, radius + SKIN), n: hit.normal };
}
