/**
 * What grows by the rivers and lakes of cloud/rivers-lakes (tools/objects/planet-rivers/bank.ts there, on its ../living-ground): the same trees and small plants on the river's own ground (src/makers/ground/rivers),
 * and a second company with its feet in slow water. The ground is read from the two grids of the old program, so that a plant stands where it stood.
 */
import { aboutPlace, bankAt, type Maker } from '../../ground/core';
import { noise, sat, smooth } from '../kit';
import type { Setup } from '../places/setup';
import type { Site, Spot } from '../places/place';
import type { Look } from '../growth/tree';
import type { Borne } from './borne';
import type { Log, Sprout } from './wood/floor';
import { type Grown, type Living, LivingPlace, type OldSky } from './places';
import { TREES } from '../trees/all';

interface Bank { T: number; wet: number; cover: number; open: number; patch: number; trees: string[]; bushes?: string[]; herbs: string[]; margin?: string[]; reach: number; herb: number; look?: Look; litter?: number; logs?: number }
const MEADOW = ['fescue', 'meadow', 'lawn', 'buttercup', 'daisy', 'parsley', 'clover', 'dandelion', 'thistle'];
/** The old records, word for word. `autumn`, `jungle` and `dry` stood by no picture that was kept. */
const BANKS = {
  gravel: { T: 10, wet: 0.52, cover: 0.85, open: -0.02, patch: 90, trees: ['birch', 'willow', 'spruce', 'oak'], bushes: ['hazel'], herbs: MEADOW, margin: ['sedge', 'tussock', 'moss'], reach: 380, herb: 70, logs: 3 },
  torrent: { T: 7, wet: 0.6, cover: 0.9, open: -0.2, patch: 60, trees: ['spruce', 'birch', 'pine'], herbs: ['fescue', 'fern', 'moss', 'bracken', 'heather', 'seedling'], margin: ['moss', 'fern', 'sedge'], reach: 200, herb: 45, logs: 4 },
  lowland: { T: 11, wet: 0.6, cover: 0.8, open: 0.05, patch: 130, trees: ['willow', 'oak', 'birch', 'maple'], bushes: ['hazel'], herbs: [...MEADOW, 'nettle', 'tussock'], margin: ['reed', 'cattail', 'sedge'], reach: 600, herb: 80, logs: 1 },
  peat: { T: 6, wet: 0.78, cover: 0.22, open: 0.30, patch: 120, trees: ['pine', 'birch'], herbs: ['heather', 'tussock', 'moss', 'sedge', 'fescue'], margin: ['sedge', 'moss', 'tussock'], reach: 400, herb: 70 },
} satisfies Record<string, Bank>;
/** Which of them stands by which water. The commands of the old pictures were not kept: read off the pictures themselves. */
const BY: Readonly<Record<string, keyof typeof BANKS>> = { 'river gravel': 'gravel', 'river torrent': 'torrent', 'river lowland': 'lowland', 'river flood': 'lowland', 'river peat': 'peat', 'river planet': 'lowland', 'river planet low': 'lowland', 'river planet hand': 'lowland', 'river planet drone': 'lowland', 'lake pond': 'lowland', 'lake bog': 'peat' };
export const hasBank = (m: string): boolean => m in BY;

/** Ground, turf and height over the water, read between the points of two grids about the eye as the old plant maker did: `n` a side, `d` apart. Asked of the river in squares of this many points. */
const PART = 32;
class Grid {
  private readonly parts = new Map<number, Float32Array>(); private readonly x0: number; private readonly y0: number;
  constructor(private readonly maker: Maker, eye: readonly [number, number], private readonly n: number, private readonly d: number) { this.x0 = eye[0] - 0.5 * n * d; this.y0 = eye[1] - 0.5 * n * d; }
  private at(i: number, j: number): number {
    const I = i >> 5, J = j >> 5, key = J * 4096 + I; let p = this.parts.get(key);
    if (!p) { const q = new Float32Array(2 * PART * PART); for (let b = 0; b < PART; b++) for (let a = 0; a < PART; a++) { q[2 * (b * PART + a)] = this.x0 + (I * PART + a) * this.d; q[2 * (b * PART + a) + 1] = this.y0 + (J * PART + b) * this.d; } this.parts.set(key, p = bankAt(this.maker, q)); }
    this.now = p; return 3 * ((j & 31) * PART + (i & 31));
  }
  private now!: Float32Array;
  /** 0 ground, 1 turf, 2 over the water; null outside. */
  read(x: number, y: number, c: 0 | 1 | 2): number | null {
    const u = (x - this.x0) / this.d, v = (y - this.y0) / this.d; if (u < 0 || v < 0 || u >= this.n - 1 || v >= this.n - 1) return null;
    const i = u | 0, j = v | 0, s = u - i, t = v - j, g = (a: number, b: number) => { const o = this.at(i + a, j + b); return this.now[o + c]!; };
    return (g(0, 0) * (1 - s) + g(1, 0) * s) * (1 - t) + (g(0, 1) * (1 - s) + g(1, 1) * s) * t;
  }
}

class BankPlace implements Living {
  readonly herbs: readonly string[]; readonly autumn = 0; readonly sheds: readonly string[]; readonly sky: OldSky = {}; readonly view: Living['view'];
  private readonly main: LivingPlace; private readonly margin: LivingPlace | null; private readonly eye: readonly [number, number]; private readonly b: Bank; private readonly read: (x: number, y: number, c: 0 | 1 | 2) => number;
  constructor(maker: Maker) {
    const b: Bank = this.b = BANKS[BY[maker]!], a = aboutPlace(maker), eye = this.eye = [a.eye[0], a.eye[1]] as const, near = new Grid(maker, eye, 700, 0.10), /* The planet's own river has turf in its land's records under the river too: what grows there ends a hand deep in the water. The old small rivers have none there, and a flood stands over its own. */ dry = maker.startsWith('river planet') ? (up: number) => smooth(-0.25, -0.05, up) : () => 1, far = new Grid(maker, eye, 900, 2 * b.reach / 900), read = this.read = (x, y, c) => near.read(x, y, c) ?? far.read(x, y, c) ?? 0, e = 0.35;
    const S: Site = { seed: 40, cover: b.cover, land: (x, y) => smooth(b.open - 0.1, b.open + 0.14, noise(x / b.patch, y / b.patch, 3.3, 49) + 0.4 * noise(x / b.patch * 3.1, y / b.patch * 3.1, 1.3, 50)),
      at: (x, y): Spot => { const up = read(x, y, 2); return { z: read(x, y, 0), gx: (read(x + e, y, 0) - read(x - e, y, 0)) / (2 * e), gy: (read(x, y + e, 0) - read(x, y - e, 0)) / (2 * e), T: b.T, wet: Math.max(sat(b.wet + 0.06 * noise(x / 9, y / 9, 6, 40)), up < 0.5 ? 1 - 0.55 * sat((up - 0.03) / 0.5) : 0), soil: sat(read(x, y, 1)) * dry(up) }; } };
    // Plants with their feet in slow water or on the damp rim.
    const M: Site = { ...S, seed: 77, at: (x, y) => { const q = S.at(x, y), up = read(x, y, 2), band = smooth(-0.40, -0.12, up) * smooth(0.45, 0.12, up); return { ...q, soil: band * sat(read(x, y, 1) + (up < 0.12 ? 0.8 * smooth(0, 0.5, noise(x / 11, y / 11, 2, 61)) : 0)), wet: up < 0.05 ? 1 : q.wet }; } };
    const to = [Math.atan2(a.look[1] - a.eye[1], a.look[0] - a.eye[0]) * 180 / Math.PI, 0] as [number, number], common = { eye: [...eye] as [number, number], high: 2, to, reach: b.reach, stones: 0 };
    // None within 7 m of the eye (bank.ts, `clear`), none that the wood itself was not asked for.
    this.main = new LivingPlace(maker, { ...common, site: S, trees: b.trees, ...b.bushes && { bushes: b.bushes }, herbs: b.herbs, herb: b.herb, litter: b.litter ?? 1, keep: s => { const r = Math.hypot(s.x - eye[0], s.y - eye[1]); return r > 7 && r < b.reach; } } satisfies Setup);
    this.margin = b.margin ? new LivingPlace(maker, { ...common, site: M, trees: [], herbs: b.margin, herb: Math.min(b.herb, 60), more: 1.5, litter: 0 } satisfies Setup, (x, y) => Math.max(0.35, this.main.light(x, y))) : null;
    this.herbs = [...b.herbs, ...b.margin ?? []]; this.sheds = this.main.sheds; this.view = { eye: a.eye, look: a.look, fov: a.fov };
  }
  base(x: number, y: number): number { return this.read(x, y, 0) + Math.max(0, -this.read(x, y, 2)); }
  deep(x: number, y: number): number { return Math.max(0, -this.read(x, y, 2)); }
  /** The ground itself is the river's (makers/ground/makers.ts). */
  ground(x: number, y: number): { z: number; sent: [number, number, number] } { return { z: this.read(x, y, 0), sent: [0.1, 0.1, 0.05] }; }
  /** What a living place gives counts from under its eye; here from the maker's own middle. */
  private *moved<T extends { x: number; y: number }>(f: (x0: number, y0: number, x1: number, y1: number) => Iterable<T>, x0: number, y0: number, x1: number, y1: number): Iterable<T> { const [a, b] = this.eye; for (const s of f(x0 - a, y0 - b, x1 - a, y1 - b)) { s.x += a; s.y += b; yield s; } }
  trees(x0: number, y0: number, x1: number, y1: number, large?: boolean): Iterable<Grown> { return this.moved((...q) => this.main.trees(...q, large), x0, y0, x1, y1); }
  plants(q: number, band: number, x0: number, y0: number, x1: number, y1: number, amount?: number): Iterable<Sprout> { const n = this.b.herbs.length; return this.moved((...r) => q < n ? this.main.plants(q, band, ...r, amount) : this.margin!.plants(q - n, band, ...r, amount), x0, y0, x1, y1); }
  *borne(x0: number, y0: number, x1: number, y1: number, fine: boolean): Iterable<Borne> { const [a, b] = this.eye; for (const s of this.main.borne(x0 - a, y0 - b, x1 - a, y1 - b, fine)) yield { ...s, at: [s.at[0] + a, s.at[1] + b, s.at[2]] }; }
  litter(x0: number, y0: number, x1: number, y1: number): Iterable<Sprout & { tree: string }> { return this.moved((...q) => this.main.litter(...q), x0, y0, x1, y1); }
  *logs(x0: number, y0: number, x1: number, y1: number): Iterable<Log> {
    yield* this.moved((...q) => this.main.logs(...q), x0, y0, x1, y1);
    // Logs the floods left on the bars, along the stream (bank.ts, the last loop).
    const { b, eye, view } = this, dir = [view.look[0] - view.eye[0], view.look[1] - view.eye[1]] as const, l = Math.hypot(...dir), half = view.fov * Math.PI / 360 + 0.12;
    for (let k = 0, m = 0; k < 400 && m < (b.logs ?? 0); k++) {
      const h = (q: number) => 0.5 + 0.5 * Math.sin(k * 127.1 + q * 311.7), r = 5 + 26 * h(1), w = (h(2) - 0.5) * 2 * half, x = eye[0] + r * (dir[0] * Math.cos(w) - dir[1] * Math.sin(w)) / l, y = eye[1] + r * (dir[1] * Math.cos(w) + dir[0] * Math.sin(w)) / l, up = this.read(x, y, 2);
      if (up < 0.05 || up > 0.5 || this.read(x, y, 1) > 0.4) continue; m++;
      if (x < x0 || x >= x1 || y < y0 || y >= y1) continue;
      const turn = h(3) * 0.8 + Math.atan2(dir[1], dir[0]), L = 1.8 + 4 * h(5), z = this.read(x, y, 0), species = b.trees.map((_, i) => b.trees[(k + i) % b.trees.length]!).find(t => t in TREES)!;
      yield { x, y, z, turn, species, log: { r: Math.round(1000 * (0.06 + 0.13 * h(4))) / 1000, L, ground: [-0.5, -0.25, 0, 0.25, 0.5].map(t => Math.round(1000 * (this.read(x + Math.cos(turn) * L * t, y + Math.sin(turn) * L * t, 0) - z)) / 1000), id: 900 + k } };
    }
  }
}
const made = new Map<string, Living>();
export function bankPlace(maker: Maker): Living { let p = made.get(maker); if (!p) made.set(maker, p = new BankPlace(maker)); return p; }
