/**
 * Hands that lay brick by brick and tile by tile. The laws (courses, Flemish bond, joints, worn edges, the mortar behind) are those of buildings/solid.ts on
 * cloud/architecture 3b760193d; more matters and shapes of openings come with the content jobs. Metres, z up.
 */
import { randF32 } from '../../core/random/rng';
import type { V3 } from '../../core/matter/types';
import { packNormal } from '../../engine/surface/ball';

/** What a face or a piece is made of: the parts of the record's materials (index.ts), as the shader counts them. */
export const PART = { wall: 0, brick: 1, mortar: 2, tile: 3, wood: 4, glass: 5 } as const;
export type Part = typeof PART[keyof typeof PART];
/** Words a corner: place, normal, part with edge and own number, place on the piece. */
export const CORNER_WORDS = 6;

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };

/** A flat face: u along `x`, v along `y`, d out of it. */
export interface Face { o: V3; x: V3; y: V3; n: V3; long: number }
export const face = (o: V3, x: V3, y: V3, long: number): Face => ({ o, x, y, n: unit(cross(x, y)), long });
export const at = (f: Face, u: number, v: number, d: number): V3 => add(add(add(f.o, f.x, u), f.y, v), f.n, d);
/** A hole in a face: from `u` and `v`, `w` wide and `h` high. */
export interface Hole { u: number; v: number; w: number; h: number }
/** What is left of a course from `a` to `b` once the holes at height v are out. */
export function solid(a: number, b: number, v: number, holes: readonly Hole[]): [number, number][] {
  let s: [number, number][] = b > a ? [[a, b]] : [];
  for (const h of holes) if (v > h.v && v < h.v + h.h) s = s.flatMap(([p, q]) => [[p, Math.min(q, h.u)], [Math.max(p, h.u + h.w), q]] as [number, number][]).filter(([p, q]) => q - p > 1e-6);
  return s;
}

/** A brick: length, breadth, height; the joint; how far the mortar stands back; the worn edge. */
export const BRICK = { long: 0.215, short: 0.1025, high: 0.065, joint: 0.01, back: 0.005, edge: 0.003 } as const;
export const COURSE = BRICK.high + BRICK.joint;
export const TILE = { wide: 0.165, long: 0.265, thick: 0.012, gauge: 0.1 } as const;

export class Mason {
  private readonly places: number[] = []; private readonly words: number[] = []; readonly index: number[] = [];
  private count = 0; private drawn = 0;
  constructor(private readonly seed: number) {}
  /** 0 to 1, the next one of this building. */
  u(): number { return randF32(this.seed, 7003, this.drawn++, 0); }

  corner(p: V3, n: V3, part: Part, edge: number, own: number, u = 0, v = 0): number {
    this.places.push(...p); this.words.push(packNormal(unit(n)), part | Math.round(edge * 255) << 8 | Math.round(own * 255) << 16, uvWord(u, v));
    return this.count++;
  }
  /** Four corners, anticlockwise from outside. */
  quad(a: V3, b: V3, c: V3, d: V3, part: Part, own = 0.5): void {
    const n = unit(cross(add(c, a, -1), add(d, b, -1))), w = Math.hypot(...add(b, a, -1)), h = Math.hypot(...add(d, a, -1)), i = this.corner(a, n, part, 0, own, 0, 0);
    this.corner(b, n, part, 0, own, w, 0); this.corner(c, n, part, 0, own, w, h); this.corner(d, n, part, 0, own, 0, h);
    this.index.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** One brick in a face, its edges worn: a little out of the plane and out of true, each its own way. */
  brick(f: Face, u0: number, u1: number, v0: number, v1: number): void {
    const own = this.u(), out = 0.0015 * (0.4 + this.u()), tu = 0.02 * (this.u() - 0.5), tv = 0.02 * (this.u() - 0.5), e = Math.min(BRICK.edge, 0.3 * (u1 - u0), 0.3 * (v1 - v0)), first = this.count, mu = (u0 + u1) / 2, mv = (v0 + v1) / 2;
    const rim: [number, number][] = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], sides: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    rim.forEach(([u, v], i) => this.corner(at(f, u, v, -BRICK.back - 0.004), add(add(f.n, f.x, sides[i]![0]), f.y, sides[i]![1]), PART.brick, 1, own, u - u0, v - v0));
    rim.forEach(([u, v], i) => { const [s, t] = sides[i]!, x = u - e * s, y = v - e * t; this.corner(at(f, x, y, out + tu * (x - mu) + tv * (y - mv)), add(add(f.n, f.x, 0.2 * s - tu), f.y, 0.2 * t - tv), PART.brick, 0, own, x - u0, y - v0); });
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.index.push(first + i, first + j, first + 4 + j, first + i, first + 4 + j, first + 4 + i); }
    this.index.push(first + 4, first + 5, first + 6, first + 4, first + 6, first + 7);
  }
  /** A sheet over what is solid of a face, in strips between the heights where that changes. `span`: the ends of the face at height v, straight between `bends`. */
  sheet(f: Face, v0: number, v1: number, d: number, part: Part, holes: readonly Hole[] = [], span: (v: number) => [number, number] = () => [0, f.long], bends: readonly number[] = []): void {
    const cuts = [...new Set([v0, v1, ...bends, ...holes.flatMap(h => [h.v, h.v + h.h])])].filter(v => v >= v0 && v <= v1).sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i]!, b = cuts[i + 1]!, low = solid(...span(a), (a + b) / 2, holes), high = solid(...span(b), (a + b) / 2, holes);
      low.forEach(([p, q], k) => { const [s, t] = high.length === low.length ? high[k]! : [(p + q) / 2, (p + q) / 2]; this.quad(at(f, p, a, d), at(f, q, a, d), at(f, t, b, d), at(f, s, b, d), part); });
    }
  }
  /** A face laid in Flemish bond, stretcher and header by turns, each course half a step on, with its mortar behind. */
  lay(f: Face, v0: number, v1: number, holes: readonly Hole[] = [], span: (v: number) => [number, number] = () => [0, f.long], bends: readonly number[] = []): void {
    this.sheet(f, v0, v1, -BRICK.back, PART.mortar, holes, span, bends);
    const step = BRICK.long + BRICK.short + 2 * BRICK.joint, g = BRICK.joint / 2;
    for (let j = 0, v = v0; v + BRICK.high <= v1 + 1e-6; j++, v += COURSE) for (const [p, q] of solid(...span(v + BRICK.high), v + COURSE / 2, holes)) {
      const joints = [p];
      for (let u = Math.floor(p / step) * step - (j & 1 ? step / 2 : 0); u < q; u += step) for (const w of [u, u + BRICK.long + BRICK.joint]) if (w > p + 0.05 && w < q - 0.05) joints.push(w);
      joints.push(q);
      for (let i = 0; i + 1 < joints.length; i++) this.brick(f, joints[i]! + (i ? g : 0), joints[i + 1]! - (i + 2 < joints.length ? g : 0), v + g, v + g + BRICK.high);
    }
  }
  /** Bricks on end over a hole. */
  soldiers(f: Face, u0: number, u1: number, v: number): void {
    const n = Math.max(1, Math.round((u1 - u0) / COURSE)), w = (u1 - u0) / n, g = BRICK.joint / 2;
    for (let i = 0; i < n; i++) this.brick(f, u0 + i * w + g, u0 + (i + 1) * w - g, v + g, v + BRICK.long + g);
  }
  /** A slope hung with plain tiles from the eaves up, each course half a tile on, lying on the one below. */
  tiles(f: Face, high: number): void {
    const step = TILE.wide + 0.003, t = TILE.thick;
    for (let j = 0, v = -0.04; v < high; j++, v += TILE.gauge) for (let u = j & 1 ? -step / 2 : 0; u < f.long; u += step) {
      const a = Math.max(0, u), b = Math.min(f.long, u + TILE.wide), top = Math.min(high, v + TILE.long);
      if (b - a < 0.02) continue;
      // Its lower end lies on two others, its upper one on the batten.
      const own = this.u(), low = 2.6 * t + 0.003 * this.u(), up = low - 1.6 * t * (top - v) / TILE.long, y = v + 0.006 * (this.u() - 0.5), p = (x: number, w: number, d: number) => at(f, x, w, d), first = this.count, n = add(f.n, f.y, (low - up) / (top - v));
      this.corner(p(a, y, low), n, PART.tile, 0.4, own, 0, 0); this.corner(p(b, y, low), n, PART.tile, 0.4, own, b - a, 0); this.corner(p(b, top, up), n, PART.tile, 0, own, b - a, TILE.long); this.corner(p(a, top, up), n, PART.tile, 0, own, 0, TILE.long);
      this.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
      this.quad(p(a, y, low - t), p(b, y, low - t), p(b, y, low), p(a, y, low), PART.tile, own);
      this.quad(p(a, top, up - t), p(a, y, low - t), p(a, y, low), p(a, top, up), PART.tile, own); this.quad(p(b, y, low - t), p(b, top, up - t), p(b, top, up), p(b, y, low), PART.tile, own);
    }
  }
  /** Half round tiles along a level ridge from a to b. */
  ridge(a: V3, b: V3, r: number): void {
    const l = Math.hypot(...add(b, a, -1)), x = unit(add(b, a, -1)), side = unit(cross([0, 0, 1], x)), n = Math.max(1, Math.round(l / 0.3)), S = 6;
    for (let i = 0; i < n; i++) {
      const own = this.u(), q = r * (1 + 0.04 * this.u()), first = this.count;
      for (const e of [i / n, (i + 1) / n - 0.004 / l]) for (let k = 0; k <= S; k++) { const c = Math.cos(Math.PI * k / S), s = Math.sin(Math.PI * k / S), o: V3 = [side[0] * c, side[1] * c, s]; this.corner(add(add(a, x, e * l), o, q), o, PART.tile, e === i / n ? 0.6 : 0.2, own, 0.3 * (e * n - i), q * k); }
      for (let k = 0; k < S; k++) { const p = first + k, w = p + S + 1; this.index.push(p, p + 1, w + 1, p, w + 1, w); }
    }
  }
  made(): { index: Uint32Array<ArrayBuffer>; words: Uint32Array<ArrayBuffer> } {
    const f = new Float32Array(this.count * CORNER_WORDS), w = new Uint32Array(f.buffer);
    for (let i = 0; i < this.count; i++) for (let k = 0; k < 3; k++) { f[i * CORNER_WORDS + k] = this.places[3 * i + k]!; w[i * CORNER_WORDS + 3 + k] = this.words[3 * i + k]!; }
    return { index: Uint32Array.from(this.index), words: w };
  }
}
/** Two lengths from 0 to 16 m in one word, a quarter of a millimetre apart. */
function uvWord(u: number, v: number): number { const q = (x: number) => Math.round(Math.min(Math.max(x / 16, 0), 1) * 65535); return (q(v) << 16 | q(u)) >>> 0; }
