/**
 * One question for everything solid about one world: how far to the nearest solid thing, and along a way when a body of this size first
 * touches. Places are metres from the world's centre on its turning ground. Far off it costs a square root. Nearer, bounds of the ground prove
 * that a ball about the body is empty and the body jumps to its edge; only inside NEAR are triangles and shapes looked at, one by one.
 * Nothing is sampled along the way, so no speed goes through. Work is limited by a count: when it runs out the body stops short.
 */
import type { Stuff } from '../../core/matter/types';
import { ballEntry } from '../../core/camera/ground-contact';
import { faceOf } from '../../core/math/cube';
import { Ground, NOT_MADE, ROCK, gapTriangle, off, type Matter, type Relief } from './ground';
import { boundOf, gap, gapLine, out, type Cone, type Kind, type Shape } from './shapes';
import { backOf, boxed, crossed, type Bodies } from './bodies';
import { along, aside, dot, into, len, mul, outOf, sub, type Turn, type V3 } from './vec';

/** A ball of radius r, or an upright one drawn out: r about the line from its place along `up` for `tall` m. */
export interface Body { r: number; tall: number; up: V3 }
export interface Touch {
  /** Share of the way done. */ t: number; at: V3;
  /** Out of the solid, towards the body. */ n: V3;
  what: string; grip?: number; stuff?: Stuff;
  land?: true;
  /** Address of the moving thing it belongs to. */ mover?: string;
}

/** Things a rule strews over the ground: trees, boulders. Asked by cell; a thing belongs to the cell its foot is in. */
export interface Strewn {
  /** Width of its cells, m, about 16. */ cellM: number;
  /** Nothing solid of it is higher over the highest ground near it, m, or farther from its foot. */ tall: number; wide: number;
  /** Solids of a cell, a function of the cell's address alone. `n`: cells across a face. */
  in(face: number, n: number, i: number, j: number): readonly Shape[];
}
/** Things given as they are: a building, a bridge, a floating island that stands still. */
export interface Group { name: string; c: V3; r: number; shapes: readonly Shape[] }
export const group = (name: string, shapes: readonly Shape[]): Group => {
  const b = shapes.map(boundOf), n = b.length || 1, c: V3 = [0, 0, 0];
  for (const x of b) for (let k = 0; k < 3; k++) c[k]! += x.c[k]! / n;
  return { name, c, r: Math.max(0, ...b.map(x => len(sub(x.c, c)) + x.r)), shapes };
};
/** Something large that moves: shapes on its own axes and a place and turn that are a function of the step's number. */
export interface Mover { address: string; r: number; shapes: readonly Shape[]; pose(step: number): { at: V3; turn: Turn } }
/** A body of triangles or round cones as it is drawn (bodies.ts), put somewhere. `rows`: its own axes on the ground's, and with them its size and any mirror. */
export interface Put { name: string; what: string; stuff?: Stuff; at: V3; r: number; rows: Turn; bodies: Bodies; part: number }
/** Hollows cut from the ground: inside `c`, `r` what is in one of the round cones is free. They must run on past the ground's face by more than a body. */
export interface Cave { c: V3; r: number; hollows: readonly Cone[]; what?: string; stuff?: Stuff }

export interface Contents { relief: Relief; strewn?: readonly Strewn[]; groups?: readonly Group[]; movers?: readonly Mover[]; caves?: readonly Cave[] }

/** The gap kept between a body and what it touches, m. */
export const SKIN = 0.001;
/** Nearer than this, m, single triangles and shapes are looked at; so long are the pieces a way is cut into there. */
const NEAR = 4;
/** Most empty balls and most near pieces for one way: past them the body stops short. */
export const FAR_COUNT = 512, NEAR_COUNT = 64;
export const TOO_LONG = 'too long a way', UNMADE = 'not made yet';

interface Cell { shapes: readonly Shape[]; c: V3[]; r: number[] }
const cellOf = (shapes: readonly Shape[]): Cell => { const b = shapes.map(boundOf); return { shapes, c: b.map(x => x.c), r: b.map(x => x.r) }; };

export class Space {
  readonly ground: Ground;
  private readonly groups: (Group & { cell: Cell })[];
  private readonly movers: (Mover & { cell: Cell })[];
  private poses: { at: V3; turn: Turn }[] = [];
  private readonly rules: { rule: Strewn; n: number; cells: Map<number, Cell> }[];
  private readonly tall: number; private readonly bare: boolean;
  /** Work done: empty balls, near pieces, triangles and shapes asked. For counting costs only. */
  readonly count = { balls: 0, pieces: 0, triangles: 0, shapes: 0 };
  step = 0; tops = 0;

  /** What stands near the visitor now, brought anew as things come and go (near.ts). In order of name. */
  puts: readonly Put[] = [];

  constructor(readonly contents: Contents) {
    this.ground = new Ground(contents.relief);
    this.groups = (contents.groups ?? []).map(g => ({ ...g, cell: cellOf(g.shapes) }));
    // In order of address, never of distance.
    this.movers = [...contents.movers ?? []].sort((a, b) => a.address < b.address ? -1 : 1).map(m => ({ address: m.address, r: m.r, shapes: m.shapes, pose: s => m.pose(s), cell: cellOf(m.shapes) }));
    this.rules = (contents.strewn ?? []).map(rule => { let n = 1; while (Math.PI / 2 * contents.relief.radiusM / (2 * n) >= rule.cellM) n *= 2; return { rule, n, cells: new Map() }; });
    this.tall = Math.max(0, ...this.rules.map(r => r.rule.tall)); this.bare = !this.rules.length;
    this.at(0);
  }
  /** Puts what moves where it is at a step. */
  at(step: number): void { this.step = step; this.poses = this.movers.map(m => m.pose(step)); }
  /** The place and turn of a moving thing at the step before or at this one. */
  pose(address: string, step: number) { return this.movers.find(m => m.address === address)?.pose(step); }

  private strewnIn(k: number, face: number, i: number, j: number): Cell {
    const { rule, n, cells } = this.rules[k]!, key = (face * n + j) * n + i, old = cells.get(key);
    if (old) return old;
    const made = cellOf(rule.in(face, n, i, j));
    if (cells.size >= 4096) cells.delete(cells.keys().next().value!);
    cells.set(key, made);
    return made;
  }
  private strewnNear(k: number, d: V3, reach: number, each: (c: Cell) => void): void {
    const { rule, n } = this.rules[k]!;
    cellsOf(d, (reach + rule.wide) * 1.05, this.contents.relief.radiusM, n, (face, i, j) => each(this.strewnIn(k, face, i, j)));
  }

  /** A ball of this radius about `p` holds nothing solid. Never too large; 0 or less only near something. */
  clear(p: V3): number {
    this.count.balls++;
    const { relief } = this.contents, R = relief.radiusM, l = len(p), alt = l - R;
    let c = alt - relief.most - this.tall;
    if (c < 0.5 * alt) {
      const d = l > 0 ? mul(p, 1 / l) : [0, 0, 1] as V3, hollow = this.caveAt(p);
      const g = Math.max(hollow ?? -Infinity, this.over(p, d, alt, 0));
      if (this.bare) c = Math.max(c, g);
      else {
        const with_ = Math.max(c, this.over(p, d, alt, this.tall));
        c = with_ > NEAR ? with_ : Math.max(with_, Math.min(g, this.among(p, d)));
      }
    }
    for (const g of this.groups) { const f = len(sub(p, g.c)) - g.r; if (f < c) c = Math.min(c, Math.max(f, this.inCell(g.cell, p, c))); }
    for (const g of this.puts) { const f = len(sub(p, g.at)) - g.r; if (f < c) { let n = Math.min(Math.max(c, 0), 1.5 * NEAR); this.put(g, p, n, (t, o) => { n = Math.min(n, gapTriangle(t, o, p, UP, 0, true)); }, s => { n = Math.min(n, gap(s, p)); }); c = Math.min(c, Math.max(f, n)); } }
    for (let k = 0; k < this.movers.length; k++) { const m = this.movers[k]!, q = this.poses[k]!, f = len(sub(p, q.at)) - m.r; if (f < c) c = Math.min(c, Math.max(f, this.inCell(m.cell, into(q.turn, sub(p, q.at)), c))); }
    return c;
  }
  /** The largest ball found by asking for the highest ground within shorter and shorter reaches. */
  private over(p: V3, d: V3, alt: number, more: number): number {
    const { relief } = this.contents, R = relief.radiusM, high = (reach: number) => { this.tops++; return alt - more - relief.top(d, reach); };
    let c = alt - relief.most - more;
    if (alt - more <= relief.least) return c;
    // The height straight under is the most it can be; most often six tenths of it are free at once.
    let r = Math.min(high(0), len(p));
    if (r <= c) return c;
    r = 0.6 * r;
    for (let n = 0; n < 5 && r > c && r > 1; n++) {
      // Over the angle a ball of radius r covers from here.
      const free = Math.min(r, high(1.05 * r * Math.max(R / len(p), 1)));
      if (free > c) c = free;
      if (free > 0.4 * r) break;
      r = Math.max(free, 0.35 * r);
    }
    return c;
  }
  private inCell(cell: Cell, p: V3, most: number): number {
    let c = most;
    for (let k = 0; k < cell.r.length; k++) { const f = len(sub(p, cell.c[k]!)) - cell.r[k]!; if (f < c) { this.count.shapes++; c = Math.min(c, Math.max(f, gap(cell.shapes[k]!, p))); } }
    return c;
  }
  private among(p: V3, d: V3): number {
    let c = 16;
    for (let k = 0; k < this.rules.length; k++) this.strewnNear(k, d, 16, cell => { c = Math.min(c, this.inCell(cell, p, c)); });
    return c;
  }

  /** In or near a cave: the free distance there, over the ground or inside a hollow, whichever is more. Undefined away from caves. */
  private caveAt(p: V3): number | undefined { const caves = this.cavesNear(p, 0); return caves.length ? this.free(caves, p) : undefined; }
  private cavesNear(p: V3, near: number): readonly Cave[] { return this.contents.caves?.filter(v => len(sub(p, v.c)) < v.r + near) ?? NO_CAVES; }
  private lastWall?: Cave;
  /** Both are never more than the true distance, so the larger is not either. `out` holds the way to the free side. */
  private free(caves: readonly Cave[], p: V3): number {
    let best = -Infinity, x = 0, y = 0, z = 1;
    for (const v of caves) for (const h of v.hollows) { const f = -gap(h, p); if (f > best) { best = f; x = -out[0]; y = -out[1]; z = -out[2]; this.lastWall = v; } }
    // Under the ground only the hollow counts, and it is the usual case.
    const l = len(p), under = l - this.contents.relief.radiusM < this.ground.height(mul(p, 1 / l));
    if (!(under && best > 0)) { const g = this.overGround(p, 1.5); if (g > best) { this.lastWall = undefined; return g; } }
    out[0] = x; out[1] = y; out[2] = z;
    return best;
  }
  private readonly nearby: number[] = [];
  /** Distance from the ground's triangles, below zero under them, no farther than `reach`; way out in `out`. */
  private overGround(p: V3, reach: number): number {
    const l = len(p), d = mul(p, 1 / l), under = l - this.contents.relief.radiusM < this.ground.height(d), t = this.nearby;
    t.length = 0; this.ground.triangles(p, reach, t); this.count.triangles += t.length / 9;
    let c = reach; out[0] = d[0]; out[1] = d[1]; out[2] = d[2];
    for (let o = 0; o < t.length; o += 9) { const f = Math.abs(gapTriangle(t, o, p, d, 0)); if (f < c) { c = f; const s = f > 1e-9 && under && dot(off, d) < 0 ? -1 : 1; out[0] = off[0] * s; out[1] = off[1] * s; out[2] = off[2] * s; } }
    return under ? -c : c;
  }

  /**
   * The nearest solid thing to a body, up to `reach` m off: how far (below zero: that deep inside), the way out and what it is.
   * `each`: called with everything that near.
   */
  nearest(p: V3, body: Body, reach: number, each?: (gap: number, n: V3, kind: Kind, mover?: string) => void): { gap: number; n: V3; what: string; grip?: number; mover?: string } | undefined {
    let best: ReturnType<Space['nearest']>;
    const is = (g: number, n: V3, kind: Kind, mover?: string) => { if (g > reach) return; each?.(g, [...n], kind, mover); if (!best || g < best.gap) best = { gap: g, n: [...n], what: kind.what, grip: kind.grip, mover }; };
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
    for (const g of this.puts) if (len(sub(mid, g.at)) < g.r + wide) this.put(g, mid, wide, (t, o) => is(gapTriangle(t, o, p, body.up, body.tall, true) - body.r, off, g), s => is(gapLine(s, p, body.up, body.tall) - body.r, out, g));
    this.movers.forEach((m, k) => { const q = this.poses[k]!; if (len(sub(mid, q.at)) >= m.r + wide) return;
      const P = into(q.turn, sub(p, q.at)), U = into(q.turn, body.up);
      this.those(m.cell, along(P, U, body.tall / 2), wide, s => { const g = gapLine(s, P, U, body.tall) - body.r; is(g, outOf(q.turn, out), s, m.address); }); });
    return best;
  }
  /** What of a put body is within `reach` of a place, on the ground's axes: its triangles, nine numbers each, and its cones. */
  private put(g: Put, p: V3, reach: number, sheet: (t: ArrayLike<number>, o: number) => void, cone: (s: Cone) => void): void {
    const m = g.rows, on = (v: ArrayLike<number>, o: number): V3 => { const x = v[o]!, y = v[o + 1]!, z = v[o + 2]!; return [g.at[0] + m[0][0] * x + m[1][0] * y + m[2][0] * z, g.at[1] + m[0][1] * x + m[1][1] * y + m[2][1] * z, g.at[2] + m[0][2] * x + m[1][2] * y + m[2][2] * z]; };
    const t = this.sheet;
    boxed(g.bodies, g.part, m, sub(p, g.at), reach, (f, o) => {
      const a = on(g.bodies.p, 3 * f[o]!), b = on(g.bodies.p, 3 * f[o + 1]!), c = on(g.bodies.p, 3 * f[o + 2]!);
      for (let k = 0; k < 3; k++) { t[k] = a[k]!; t[3 + k] = b[k]!; t[6 + k] = c[k]!; if (Math.min(a[k]!, b[k]!, c[k]!) > p[k]! + reach || Math.max(a[k]!, b[k]!, c[k]!) < p[k]! - reach) return; }
      this.count.triangles++; sheet(t, 0);
    });
    const c = g.bodies.cones; if (!c) return;
    const size = Math.max(len(m[0]), len(m[1]), len(m[2]));
    for (let o = 0; o < c.length; o += 8) { const s: Cone = { form: 'cone', what: g.what, a: on(c, o), b: on(c, o + 3), ra: size * c[o + 6]!, rb: size * c[o + 7]! }; if (gap(s, p) < reach) { this.count.shapes++; cone(s); } }
  }
  private readonly sheet = new Float64Array(9);
  private those(cell: Cell, p: V3, reach: number, each: (s: Shape) => void): void {
    for (let k = 0; k < cell.r.length; k++) { const c = cell.c[k]!, x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2], r = cell.r[k]! + reach; if (x * x + y * y + z * z < r * r && gap(cell.shapes[k]!, p) < reach) { this.count.shapes++; each(cell.shapes[k]!); } }
  }

  /** The first touch of a body that goes from `p` by `way`, or undefined when the whole way is free. */
  sweep(p: V3, way: V3, body: Body): Touch | undefined {
    const L = len(way);
    if (!(L > 0)) return undefined;
    const u = mul(way, 1 / L), size = body.r + body.tall, outer = this.outer() + size;
    // Up to the shell that holds everything: a line and a ball, however far off.
    let s = 0, end = L, at = p;
    if (len(p) > outer) {
      const b = -dot(p, u), m = along(p, u, b), h2 = outer * outer - dot(m, m);
      if (b < 0 || h2 <= 0) return undefined;
      const h = Math.sqrt(h2);
      s = b - h; if (s >= L) return undefined;
      s = Math.max(s, 0); at = along(m, u, -h); if (s === 0) at = p;
      end = Math.min(L, b + h);
    }
    // A step on foot: too short to be worth a bound.
    if (end - s <= 0.5) { this.count.pieces++; const hit = this.piece(at, u, end - s, body); return hit && { ...hit, t: Math.min((s + hit.t) / L, 1), at: along(at, u, hit.t) }; }
    let balls_ = 0, pieces = 0;
    for (;;) {
      const rest = end - s;
      if (!(rest > 0)) return undefined;
      if (balls_ >= FAR_COUNT || pieces >= NEAR_COUNT) return { t: s / L, at, n: mul(u, -1), what: TOO_LONG };
      balls_++;
      const c = this.clear(at) - size;
      if (c > rest) return undefined;
      if (c > NEAR) { s += c * 0.999; at = along(at, u, c * 0.999); if (len(at) > outer && dot(at, u) > 0) return undefined; continue; }
      const piece = Math.min(rest, NEAR);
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

  /** One short piece, `L` m along `u`: each solid by itself, then the earliest. */
  private piece(p: V3, u: V3, L: number, body: Body): Touch | undefined {
    const { count } = this, wide = L / 2 + body.r + body.tall / 2 + SKIN, mid = along(along(p, u, L / 2), body.up, body.tall / 2), l = len(mid), d = mul(mid, 1 / l);
    let first = L, best: Touch | undefined;
    const take = (t: number, n: V3, { what, grip, stuff }: Kind, more?: Pick<Touch, 'mover' | 'land'>) => { if (t < first || !best && t <= first) { first = t; best = { t, at: p, n: [...n], what, grip, stuff, ...more }; } };
    if (l - this.contents.relief.radiusM - wide < this.contents.relief.most) {
      if (this.contents.relief.uncertainM?.(d) === NOT_MADE) return { t: 0, at: p, n: d, what: UNMADE };
      const caves = this.cavesNear(mid, wide);
      if (caves.length) { const h = this.through(caves, p, u, L, body); if (h) take(h.t, h.n, { what: h.wall?.what ?? GROUND.what, stuff: h.wall?.stuff }, LAND); }
      else {
        const t = this.nearby; t.length = 0;
        const tilt = body.tall > 0 ? 0.5 * len(along(body.up, d, -dot(body.up, d))) * body.tall + 0.1 : 0;
        this.ground.triangles(mid, wide, t, { from: along(p, body.up, body.tall / 2), way: mul(u, L), wide: body.r + tilt + SKIN }); count.triangles += t.length / 9;
        for (let o = 0; o < t.length; o += 9) { const h = stop(q => gapTriangle(t, o, q, body.up, body.tall), off, p, u, first, body.r); if (h !== undefined) take(h, off, GROUND, LAND); }
      }
      for (let k = 0; k < this.rules.length; k++) this.strewnNear(k, d, wide, cell => this.those(cell, mid, wide, s => { const h = stop(q => gapLine(s, q, body.up, body.tall), out, p, u, first, body.r); if (h !== undefined) take(h, out, s); }));
    }
    for (const g of this.groups) if (len(sub(mid, g.c)) < g.r + wide) this.those(g.cell, mid, wide, s => { const h = stop(q => gapLine(s, q, body.up, body.tall), out, p, u, first, body.r); if (h !== undefined) take(h, out, s); });
    for (const g of this.puts) if (len(sub(mid, g.at)) < g.r + wide) this.put(g, mid, wide, (t, o) => { const h = stop(q => gapTriangle(t, o, q, body.up, body.tall, true), off, p, u, first, body.r); if (h !== undefined) take(h, off, g); }, s => { const h = stop(q => gapLine(s, q, body.up, body.tall), out, p, u, first, body.r); if (h !== undefined) take(h, out, g); });
    this.movers.forEach((m, k) => { const q = this.poses[k]!; if (len(sub(mid, q.at)) >= m.r + wide) return;
      const P = into(q.turn, sub(p, q.at)), U = into(q.turn, u), up = into(q.turn, body.up);
      this.those(m.cell, along(along(P, U, L / 2), up, body.tall / 2), wide, s => { const h = stop(x => gapLine(s, x, up, body.tall), out, P, U, first, body.r); if (h !== undefined) take(h, outOf(q.turn, out), s, { mover: m.address }); }); });
    return best;
  }
  /** In a cave the walls are hollow, so planes prove nothing: steps no longer than the free distance, and at least 2 mm. */
  private through(caves: readonly Cave[], p: V3, u: V3, L: number, body: Body): { t: number; n: V3; wall?: Cave } | undefined {
    let t = 0;
    const bs = balls(p, body);
    for (let n = 0; n < 2048 && t < L; n++) {
      let c = Infinity, way: V3 = [0, 0, 1];
      for (const b of bs) { const f = this.free(caves, along(b, u, t)) - body.r - SKIN; if (f <= 1e-4 && dot(out, u) < -1e-9) return { t, n: [...out], wall: this.lastWall }; if (f < c) { c = f; way = [...out]; } }
      if (n === 2047) return { t, n: way };
      t += Math.max(c, 0.002);
    }
    return undefined;
  }

  /**
   * Where a body is after moving things have gone from the step before to this one: the way it makes in the axes of each is swept, so that nothing
   * fast passes over it. `riding`: the one it stands on, which carries it already.
   */
  pushed(p: V3, body: Body, riding?: string): V3 {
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

  /** Is a place within the closed skin of something put there? Asked upwards and to two sides: rooms, caves and the lee of a single sheet are not within anything. */
  within(p: V3): boolean {
    const up = mul(p, 1 / len(p)), side = aside(up), ways = [up, along(mul(side, 0.8), up, 0.6), along(mul(side, -0.8), up, 0.6)];
    return this.puts.some(g => { if (len(sub(p, g.at)) >= g.r) return false; const { q, D } = backOf(g.rows); if (!D) return false; const own = (v: V3): V3 => [dot(q[0], v) / D, dot(q[1], v) / D, dot(q[2], v) / D], o = own(sub(p, g.at)); return ways.every(w => crossed(g.bodies, g.part, o, own(w)) % 2 === 1); });
  }
  clearanceM(p: V3): number {
    const bound = this.clear(p);
    if (bound >= NEAR) return bound;
    return this.nearest(p, NO_WIDTH, NEAR)?.gap ?? NEAR;
  }
  matterAt({ at, n, land, what, grip = ROCK.hold }: Touch, r = 0): Matter {
    if (!land) return { what, hold: grip, slide: 0.6 * grip };
    const on = along(at, n, -r), l = len(on); return this.ground.matter(mul(on, 1 / l), l - this.contents.relief.radiusM);
  }
  /** Is the body clear of everything, but for the skin? */
  fits(p: V3, body: Body): boolean { if (this.puts.length && this.within(along(p, body.up, body.tall))) return false; const n = this.nearest(p, body, 0); return !n || n.gap > -SKIN; }
}
const GROUND: Kind = { what: 'ground' }, LAND = { land: true } as const, UP: V3 = [0, 0, 1], NO_CAVES: readonly Cave[] = [];
export const NO_WIDTH: Body = { r: 0, tall: 0, up: UP };
/** Balls along the body no farther apart than 0.7 of its radius. */
function balls(p: V3, body: Body): V3[] { const n = body.tall > 0 ? Math.ceil(body.tall / (0.7 * body.r)) : 0; return Array.from({ length: n + 1 }, (_, k) => along(p, body.up, n ? body.tall * k / n : 0)); }

/**
 * When a body along `u` from `p` comes within its radius and the skin of one convex solid, m, or undefined. At the nearest point stands a plane
 * with the whole solid behind it, so going as far as that plane never goes too far; the plane then turns, and again. Rounded solids need some five
 * turns, flat ones one. If forty do not do, it stops where it is, which is still free.
 */
function stop(gapAt: (p: V3) => number, way: V3, p: V3, u: V3, L: number, r: number): number | undefined {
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

/** The same question for a smooth ball about the middle, for a world whose land is not known: from outside, or undefined. */
export function sweepBall(radius: number, p: V3, way: V3): { at: V3; n: V3 } | undefined {
  const hit = ballEntry(radius, p, way);
  return hit && { at: mul(hit.normal, radius + SKIN), n: hit.normal };
}

/** Cells of width 2 / n of the cube's faces within `reach` m of a direction, once each. */
function cellsOf(d: V3, reach: number, R: number, n: number, each: (face: number, i: number, j: number) => void): void {
  const { face, u, v } = faceOf(d), l2 = 1 + u * u + v * v, du = reach * l2 / (R * Math.sqrt(1 + v * v)) * n / 2 * 1.02, dv = reach * l2 / (R * Math.sqrt(1 + u * u)) * n / 2 * 1.02;
  const x = (u + 1) / 2 * n, y = (v + 1) / 2 * n, x0 = Math.floor(x - du), x1 = Math.floor(x + du), y0 = Math.floor(y - dv), y1 = Math.floor(y + dv);
  if (x0 >= 0 && y0 >= 0 && x1 < n && y1 < n) { for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) each(face, i, j); return; }
  const seen = new Set<number>(), once = (f: number, i: number, j: number) => { const k = (f * n + j) * n + i; if (!seen.has(k)) { seen.add(k); each(f, i, j); } };
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
    if (i >= 0 && j >= 0 && i < n && j < n) { once(face, i, j); continue; }
    const a = 2 * (i + 0.5) / n - 1, b = 2 * (j + 0.5) / n - 1, k = face >> 1, q: V3 = [0, 0, 0]; q[k] = face & 1 ? -1 : 1; q[(k + 1) % 3] = a; q[(k + 2) % 3] = b;
    const f = faceOf(q), e = Math.floor((f.u + 1) / 2 * n), h = Math.floor((f.v + 1) / 2 * n);
    for (let y = Math.max(h - 1, 0); y <= Math.min(h + 1, n - 1); y++) for (let x = Math.max(e - 1, 0); x <= Math.min(e + 1, n - 1); x++) once(f.face, x, y);
  }
}
