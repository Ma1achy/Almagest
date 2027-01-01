// source: cloud/niches dress.ts
import * as det from '../../../../core/math/det';
import { type LandName, LANDS, LAND_SUNS, type Level, PLANT_WORDS, solved } from '../../../land/local-ground/niches';
import { BUSHES, SPECIES } from '../growth/species';
import '../growth/flora';
import { SHEDS } from '../herbs/litter';
import { type Vector3, mix, noise, smooth, unit } from '../kit';
import { type Borne, onTrees } from './borne';
import type { Log, Sprout } from './wood/floor';
import { CROWNS_M, ownSpot, type Grown, type Living, type OldSky } from './places';
import { type Stem, Stems, grownFor } from './wood';

export const NICHES = LANDS.map(n => `n-${n}` as const);
// source: cloud/niches view.ts
export const nicheSky = (id: string): OldSky => ({ sun: [...LAND_SUNS[id.slice(2) as LandName]], haze: 0.12 });
const WOOD: Vector3 = [0.040, 0.056, 0.022];
const inside = (l: Level, x: number, y: number, e: number): boolean => { const w = l.n * l.dx; return x > l.x0 + e * w && y > l.y0 + e * w && x < l.x0 + (1 - e) * w && y < l.y0 + (1 - e) * w; };
function between(l: Level, v: Float32Array, stride: number, k: number, x: number, y: number): number {
  const a = Math.min(l.n - 1.001, Math.max(0, (x - l.x0) / l.dx - 0.5)), b = Math.min(l.n - 1.001, Math.max(0, (y - l.y0) / l.dx - 0.5)), i = Math.floor(a), j = Math.floor(b), p = a - i, q = b - j, at = (m: number) => v[m * stride + k]!, c = j * l.n + i;
  return (at(c) * (1 - p) + at(c + 1) * p) * (1 - q) + (at(c + l.n) * (1 - p) + at(c + l.n + 1) * p) * q;
}
const SQUARE_M = 4;
interface Small extends Sprout { q: number }

export class NichePlace implements Living {
  readonly herbs: readonly string[]; readonly autumn = 0; readonly sheds: readonly string[];
  private readonly levels: readonly Level[]; private readonly eye: Vector3; private readonly way: Vector3; private readonly fov: number; private readonly stems: Stems; private readonly small = new Map<string, Small[]>(); private readonly scaleOf = new Map<number, number>();
  readonly sky: OldSky;
  constructor(id: string) {
    const o = solved(id.slice(2) as LandName), V = o.view, a0 = V[3]! * Math.PI / 180, e0 = V[4]! * Math.PI / 180, [ex, ey] = [V[0]!, V[1]!]; this.levels = o.levels; this.sky = nicheSky(id); this.fov = V[5]!;
    const eye = this.eye = [ex, ey, Math.max(this.top(ex, ey), this.wet(ex, ey)) + V[2]!], herbs: string[] = [], all: Stem[] = []; this.way = [det.cos(a0) * det.cos(e0), det.sin(a0) * det.cos(e0), det.sin(e0)];
    for (let i = 0; i < o.plants.length; i += PLANT_WORDS) {
      const kk = o.plants[i]!;
      const x = o.plants[i + 1]!;
      const y = o.plants[i + 2]!;
      const z = o.plants[i + 3]!;
      const s = o.plants[i + 4]!;
      const yaw = o.plants[i + 5]!;
      const gx = o.plants[i + 6]!;
      const gy = o.plants[i + 7]!;
      const crowd = o.plants[i + 8]!;
      const id = o.plants[i + 9]!;
      const T = o.plants[i + 10]!;
      const sit = o.plants[i + 11]!;
      const k = o.kinds[kk]!, d = det.hypot(x - eye[0], y - eye[1], z - eye[2]), S = SPECIES[k.shape] ?? BUSHES[k.shape];
      if (S) {
        const hx = x - ex, hy = y - ey, hd = det.hypot(hx, hy), big = S.H * k.scale * s, R = S.R * k.scale * s, front = (hx * det.cos(a0) + hy * det.sin(a0)) / Math.max(hd, 0.1) > 0.8;
        if (d < big * 0.32 + 0.5 || front && hd < R + Math.max(4, 2.2 * V[2]!) && big > 1.1 * V[2]!) continue;
        const bush = !!BUSHES[k.shape], raw = Math.floor(id * 509) >>> 0, q = Math.round(k.scale * 100) / 100, stem: Stem = { x, y, z, S, age: Math.max(0.05, s), crowd, side: [0, 0, 0], lean: 0, yaw, id: raw, R: S.R * q * Math.min(1, det.pow(s, 0.7)), bush, T, wet: sit > 0.05 ? 0.62 + 0.28 * sit : 0.4, snag: id % 97 < 3 };
        this.scaleOf.set(raw, q); all.push(stem); continue;
      }
      if (d < 0.5 + 0.9 * k.h * s) continue;
      let q = herbs.indexOf(k.shape); if (q < 0) q = herbs.push(k.shape) - 1;
      const lay = 0.75 * Math.min(1, 1.2 / Math.max(det.hypot(gx, gy), 1e-3)), key = `${Math.floor((x - ex) / SQUARE_M)},${Math.floor((y - ey) / SQUARE_M)}`, one: Small = { q, x: x - ex, y: y - ey, z: z - 0.004, up: unit([-gx * lay, -gy * lay, 1]), turn: yaw, size: k.scale * s, form: Math.floor(id) & 3, own: id * 0.618 % 1 }, l = this.small.get(key);
      if (l) l.push(one); else this.small.set(key, [one]);
    }
    this.herbs = herbs; this.sheds = SHEDS.filter(t => all.some(s => s.S.name === t));
    this.stems = new Stems((x0, y0, x1, y1) => ({ stems: all.filter(s => s.x >= x0 && s.x < x1 && s.y >= y0 && s.y < y1) }));
  }
  private mixed(x: number, y: number, of: (l: Level) => number): number { let z = 0; this.levels.forEach((l, q) => { if (q === 0 || inside(l, x, y, 0.004)) { const w = l.n * l.dx, d = Math.min(x - l.x0, y - l.y0, l.x0 + w - x, l.y0 + w - y) / w, t = q === 0 ? 1 : smooth(0.004, 0.05, d); z = z * (1 - t) + of(l) * t; } }); return z; }
  private top(x: number, y: number): number { return this.mixed(x, y, l => between(l, l.h, 1, 0, x, y)); }
  private wet(x: number, y: number): number { let z = -Infinity; for (const l of this.levels) if (inside(l, x, y, 0)) { const w = l.water[Math.floor((y - l.y0) / l.dx) * l.n + Math.floor((x - l.x0) / l.dx)]!; if (!Number.isNaN(w)) z = Math.max(z, w); } return z; }
  get foot(): readonly [number, number] { return [this.eye[0], this.eye[1]]; }
  open(x: number, y: number): number { return this.stems.light(x + this.eye[0], y + this.eye[1]); }
  get view(): Living['view'] { const { eye: [, , z], way, fov } = this; return { eye: [0, 0, z], look: [way[0], way[1], z + way[2]], fov }; }
  base(x: number, y: number): number { const [a, b] = this.eye; return Math.max(this.top(x + a, y + b), this.wet(x + a, y + b)); }
  deep(x: number, y: number): number { const [a, b] = this.eye; return Math.max(0, this.wet(x + a, y + b) - this.top(x + a, y + b)); }
  ground(x: number, y: number, sample: number): { z: number; sent: Vector3 } {
    const X = x + this.eye[0], Y = y + this.eye[1], first = this.levels[0]!, far = smooth(...CROWNS_M, sample) * between(first, first.tree, 1, 0, X, Y);
    const band = (c: number) => mix(this.mixed(X, Y, l => between(l, l.c, 4, c, X, Y)), WOOD[c]!, far);
    return { z: this.top(X, Y), sent: [band(0), band(1), band(2)] };
  }
  *trees(x0: number, y0: number, x1: number, y1: number, large = false): Iterable<Grown> {
    const [a, b] = this.eye;
    for (const s of this.stems.in(x0 + a, y0 + b, x1 + a, y1 + b)) { if (large && s.age < 0.3) continue; const g = grownFor(s, undefined, ownSpot(s, det.hypot(s.x - a, s.y - b))); yield { x: s.x - a, y: s.y - b, z: s.z - 0.05, stem: s, ...g, size: g.size * this.scaleOf.get(s.id)! }; }
  }
  *plants(q: number, _band: number, x0: number, y0: number, x1: number, y1: number, amount = 1): Iterable<Sprout> {
    for (let j = Math.floor(y0 / SQUARE_M); j * SQUARE_M < y1; j++) for (let i = Math.floor(x0 / SQUARE_M); i * SQUARE_M < x1; i++) for (const s of this.small.get(`${i},${j}`) ?? []) if (s.q === q && s.x >= x0 && s.x < x1 && s.y >= y0 && s.y < y1 && s.own * 89 % 1 < amount) yield s;
  }
  *borne(x0: number, y0: number, x1: number, y1: number, fine: boolean): Iterable<Borne> { if (!fine) yield* onTrees(this.trees(x0, y0, x1, y1)); }
  *litter(x0: number, y0: number, x1: number, y1: number): Iterable<Sprout & { tree: string }> {
    const [a, b] = this.eye;
    for (let i = -14; i < 14; i++) for (let j = -14; j < 14; j++) {
      const x = i + noise(i, j, 1, 5) * 0.4, y = j + noise(j, i, 2, 5) * 0.4; if (x < x0 || x >= x1 || y < y0 || y >= y1) continue;
      const X = x + a, Y = y + b; let best: Stem | undefined, bd = 1.15; for (const s of this.stems.in(X - 14, Y - 14, X + 14, Y + 14)) { if (s.bush) continue; const d = det.hypot(s.x - X, s.y - Y) / (s.R + 0.5); if (d < bd) { bd = d; best = s; } }
      if (!best || !this.sheds.includes(best.S.name)) continue;
      const e = 0.4, gx = (this.top(X + e, Y) - this.top(X - e, Y)) / (2 * e), gy = (this.top(X, Y + e) - this.top(X, Y - e)) / (2 * e); if (det.hypot(gx, gy) > 1.1) continue;
      yield { tree: best.S.name, x, y, z: this.top(X, Y) + 0.004, up: unit([-gx, -gy, 1]), turn: i * j, size: 1, form: Math.abs(i * 3 + j) % 3, own: 0.5 };
    }
  }
  *logs(): Iterable<Log> {   }
}
