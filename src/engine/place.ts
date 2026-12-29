/** Fills the ground round the eye: which cells of which kind are wanted, and the kinds' `place` for those that are new, in the workers. */
import type { Vec3 } from '../core/frames';
import { randF32 } from '../core/rng';
import { direction, faceOf } from '../photometric/body/land/cube';
import type { Land } from '../photometric/body/land/relief';
import type { Fields } from './fields/index';
import { fieldsWith, groundOfCell } from './fields/near';
import type { ItemIndex } from './items';
import { jobKey, type JobSource, type Jobs } from './jobs';
import { cellKey, type AnyKind, type Cell, type Item, type PlaceContext, type SettingsSpec } from './kind';
import type { V3 } from './matter/types';

/** A world whose ground the eye is near. `eyeM`: from its middle, on the axes that turn with the ground. */
export interface NearGround { body: string; frame: string; radiusM: number; gravity: number; seed: number; eyeM: Vec3; /** What its relief is made from; none: level ground. */ land?: Land }

/** Cells are so many to a side of a face that one is about as wide as asked in the middle of a face. */
export const cellLevel = (radiusM: number, cellM: number): number => Math.min(24, Math.max(0, Math.round(Math.log2(2 * radiusM / cellM))));
/** The middle of a cell, a unit vector, and how far its corners are from it, m. */
export function cellMiddle(c: Cell, radiusM: number): { dir: V3; reachM: number } {
  const n = 2 ** c.level, at = (i: number) => 2 * i / n - 1, dir = direction(c.at[0], at(c.at[1] + 0.5), at(c.at[2] + 0.5));
  const far = Math.max(...[0, 1].flatMap(i => [0, 1].map(j => { const d = direction(c.at[0], at(c.at[1] + i), at(c.at[2] + j)); return Math.hypot(d[0] - dir[0], d[1] - dir[1], d[2] - dir[2]); })));
  return { dir, reachM: far * radiusM };
}
/** A place in a cell, `u` and `v` from 0 to 1: a unit vector. */
export const inCell = (c: Cell, u: number, v: number): V3 => { const n = 2 ** c.level; return direction(c.at[0], 2 * (c.at[1] + u) / n - 1, 2 * (c.at[2] + v) / n - 1); };

/** Cells with a part within `reachM` of the ground under the eye. The same for the same eye, in the order of nearness. */
export function cellsRound(g: NearGround, cellM: number, reachM: number): Cell[] {
  const l = Math.hypot(...g.eyeM), height = l - g.radiusM, wide2 = reachM ** 2 - Math.max(height, 0) ** 2;
  if (!(wide2 > 0) || !(l > 0)) return [];
  const up = g.eyeM.map(x => x / l) as Vec3, wide = Math.min(Math.sqrt(wide2), g.radiusM), level = cellLevel(g.radiusM, cellM), n = 2 ** level;
  const side = Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], e1 = cross(side as unknown as V3, up), k = 1 / Math.hypot(...e1), a = e1.map(x => x * k) as unknown as V3, b = cross(up, a);
  // Near a corner of the cube a cell is a third as wide: so close together no cell is missed.
  const step = 0.3 * 2 * g.radiusM / n, most = Math.ceil((wide + 2 * g.radiusM / n) / step), found = new Map<string, { cell: Cell; far: number }>();
  for (let i = -most; i <= most; i++) for (let j = -most; j <= most; j++) {
    const { face, u, v } = faceOf([0, 1, 2].map(x => up[x]! * g.radiusM + (a[x]! * i + b[x]! * j) * step) as unknown as Vec3), at = (x: number) => Math.min(n - 1, Math.floor((x + 1) / 2 * n)), key = `${face},${at(u)},${at(v)}`;
    if (found.has(key)) continue;
    const cell: Cell = { frame: g.frame, level, at: [face, at(u), at(v)] }, m = cellMiddle(cell, g.radiusM);
    found.set(key, { cell, far: Math.hypot(...m.dir.map((x, q) => (x - up[q]!) * g.radiusM)) - m.reachM });
  }
  return [...found.values()].filter(x => x.far <= wide).sort((x, y) => x.far - y.far || (x.cell.at.join() < y.cell.at.join() ? -1 : 1)).map(x => x.cell);
}
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export const settingsOf = (k: AnyKind, chosen: Readonly<Record<string, unknown>> = {}): Record<string, unknown> =>
  ({ ...Object.fromEntries(Object.entries((k.settings ?? {}) as SettingsSpec).map(([n, s]) => [n, s.default])), ...chosen });

/** What a kind is told about a cell. */
export function placeContext(k: AnyKind, cell: Cell, g: NearGround, fields: Fields, settings: Readonly<Record<string, unknown>>): PlaceContext<any> {
  const name = [...k.id].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261), [face, i, j] = cell.at;
  // Cell, thing and question each have their own word; the kind's name goes into the seed.
  const seed = (Math.imul(g.seed, 2654435761) ^ name) >>> 0, where = randWord(seed, (cell.layer ?? 0) * 256 + face * 32 + cell.level, i, j);
  return { seed, settings, body: { id: g.body, radiusM: g.radiusM, gravity: g.gravity }, fields, chance: (n, question) => randF32(where, 4096 + question, n, face) };
}
const randWord = (a: number, b: number, c: number, d: number) => Math.floor(randF32(a, b, c, d) * 2 ** 24);

/** One cell to be filled: all that a worker must know. */
export interface PlaceAsk { kind: string; cell: Cell; ground: NearGround; settings: Readonly<Record<string, unknown>>; /** Ids of the kinds switched on, whose fields count. */ on: readonly string[] }
export interface Placed { items: Item<any, any>[] }

/** The work of placing, as a source of the one queue. The list of kinds is handed in: the engine names none. */
export const placing = (kinds: readonly AnyKind[]): JobSource => ({ id: 'place', jobs: { cell: { estimateMs: 100, run: (a: PlaceAsk): Placed => {
  const kind = kinds.find(k => k.id === a.kind)!, fields = fieldsWith(kinds.filter(k => a.on.includes(k.id)), groundOfCell(a.ground.land, a.ground.radiusM, a.cell));
  return { items: [...kind.place!.items(placeContext(kind, a.cell, a.ground, fields, a.settings), a.cell)] };
} } } });

interface Held { kind: AnyKind; cell: Cell; ask: PlaceAsk; there: boolean; /** 0 at the eye, 1 at the end of its layer's reach. */ far: number }
/** Before anything that is not seen yet, behind what is wrong by many pixels: a cell near the eye counts as this many pixels of error. */
const CELL_PX = 6;
/** Most cells kept at once; over it the farthest of each layer wait. */
const MOST_CELLS = 3000;

export class Placer {
  private held = new Map<string, Held>();
  private key = ''; private rest = '';
  private waiting = 0;
  constructor(private readonly index: ItemIndex) {}

  /** `kinds`: those switched on. `source`: from `placing`. `clock`: the host's, s: what is put now comes in from here on. True: something was placed or taken away. */
  update(kinds: readonly AnyKind[], grounds: readonly NearGround[], settings: (k: AnyKind) => Readonly<Record<string, unknown>>, jobs: () => Jobs, source: JobSource, clock = -Infinity): boolean {
    // An amount of none asks for nothing: no cell of it is looked at.
    const placed = kinds.filter(k => k.place && settings(k).amount !== 0), on = kinds.map(k => k.id);
    if (!placed.length && !this.held.size) return false;
    let changed = false;
    const least = Math.min(...placed.flatMap(k => k.place!.layers.map(l => l.cellM)), 1e9) / 10, whole = JSON.stringify([placed.map(k => [k.id, settings(k)]), on, grounds.map(g => [g.frame, g.seed, g.land])]);
    // Asked again when the eye has gone a tenth of the narrowest cell.
    const key = `${whole}${JSON.stringify(grounds.map(g => g.eyeM.map(x => Math.round(x / least))))}`;
    if (key !== this.key) {
      if (whole !== this.rest) { for (const h of this.held.values()) this.index.drop(h.cell, h.kind); changed = this.held.size > 0; this.held.clear(); this.rest = whole; }
      const want = new Map<string, Held>();
      for (const kind of placed) for (const g of grounds) kind.place!.layers.forEach((l, layer) => cellsRound(g, l.cellM, l.reachM).forEach((c, i, all) => {
        const cell: Cell = { ...c, layer }, name = `${kind.id}|${cellKey(cell)}`, had = this.held.get(name);
        // The eye's own place is no part of the answer: without it the same cell is the same question from everywhere.
        want.set(name, { kind, cell, there: had?.there ?? false, far: i / all.length, ask: had?.ask ?? { kind: kind.id, cell, ground: { ...g, eyeM: [0, 0, 0] }, settings: settings(kind), on } });
      }));
      const list = [...want].sort((a, b) => a[1].far - b[1].far || (a[0] < b[0] ? -1 : 1)).slice(0, MOST_CELLS), next = new Map(list);
      for (const [name, h] of this.held) if (!next.has(name) && h.there) { this.index.drop(h.cell, h.kind); changed = true; }
      this.held = next; this.key = key;
    }
    const open = [...this.held.values()].filter(h => !h.there);
    this.waiting = 0;
    if (!open.length) return changed;
    const queue = jobs(), came = new Map(queue.take<Placed>(source, Infinity).map(d => [d.key, d.made]));
    for (const h of open) {
      const name = jobKey(source, 'cell', h.ask), made = came.get(name), failed = queue.hopeless(name);
      if (!made && !failed) { queue.ask(source, 'cell', h.ask, CELL_PX * (1 - 0.9 * h.far)); this.waiting++; continue; }
      h.there = changed = true;
      // A cell that failed stays empty: one bad cell must not take the picture with it.
      this.index.put(h.cell, h.kind, made?.items ?? [], clock);
    }
    queue.begin(source);
    return changed;
  }
  /** The filled cells of one layer of a kind on one ground. */
  filled(kind: AnyKind, layer: number, frame: string): Cell[] { return [...this.held.values()].filter(h => h.there && h.kind === kind && h.cell.layer === layer && h.cell.frame === frame).map(h => h.cell); }
  /** Every cell that is wanted has its things. */
  get idle(): boolean { return !this.waiting; }
}
