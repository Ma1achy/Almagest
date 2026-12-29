/** Fills the ground round the eye: which cells of which kind are wanted, and the kinds' `place` for those that are new, a little a frame. */
import type { Vec3 } from '../core/frames';
import { randF32 } from '../core/rng';
import { direction, faceOf } from '../photometric/body/land/cube';
import type { Fields } from './fields/index';
import type { ItemIndex } from './items';
import type { AnyKind, Cell, PlaceContext, SettingsSpec } from './kind';
import type { V3 } from './matter/types';

/** A world whose ground the eye is near. `eyeM`: from its middle, on the axes that turn with the ground. */
export interface NearGround { body: string; frame: string; radiusM: number; gravity: number; seed: number; eyeM: Vec3 }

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
  const seed = (Math.imul(g.seed, 2654435761) ^ name) >>> 0, where = randWord(seed, face * 32 + cell.level, i, j);
  return { seed, settings, body: { id: g.body, radiusM: g.radiusM, gravity: g.gravity }, fields, chance: (n, question) => randF32(where, 4096 + question, n, face) };
}
const randWord = (a: number, b: number, c: number, d: number) => Math.floor(randF32(a, b, c, d) * 2 ** 24);

export class Placer {
  private held = new Map<string, { kind: AnyKind; cell: Cell }>();
  private key = '';
  private todo: { kind: AnyKind; cell: Cell; g: NearGround }[] = [];
  constructor(private readonly index: ItemIndex, private readonly now: () => number = () => performance.now()) {}

  /** `kinds`: those switched on. `budgetMs`: at most this long, but one cell at least. True: something was placed or taken away. */
  update(kinds: readonly AnyKind[], grounds: readonly NearGround[], fields: Fields, settings: (k: AnyKind) => Readonly<Record<string, unknown>>, budgetMs: number): boolean {
    let changed = false;
    const placed = kinds.filter(k => k.place), key = JSON.stringify([placed.map(k => [k.id, settings(k)]), grounds.map(g => {
      // Asked again when the eye has gone a tenth of the narrowest cell.
      const least = Math.min(...placed.map(k => k.place!.cellM), 1e9) / 10;
      return [g.frame, g.seed, ...g.eyeM.map(x => Math.round(x / least))];
    })]);
    if (key !== this.key) {
      const rest = JSON.stringify([placed.map(k => [k.id, settings(k)]), grounds.map(g => [g.frame, g.seed])]), want = new Map<string, { kind: AnyKind; cell: Cell; g: NearGround }>();
      if (rest !== this.rest) { for (const h of this.held.values()) this.index.drop(h.cell, h.kind); changed = this.held.size > 0; this.held.clear(); this.rest = rest; }
      for (const kind of placed) for (const g of grounds) for (const cell of cellsRound(g, kind.place!.cellM, kind.place!.reachM)) want.set(`${kind.id}|${g.frame}|${cell.level}|${cell.at.join()}`, { kind, cell, g });
      for (const [name, h] of this.held) if (!want.has(name)) { this.index.drop(h.cell, h.kind); this.held.delete(name); changed = true; }
      this.todo = [...want].filter(([name]) => !this.held.has(name)).map(([, w]) => w);
      this.key = key;
    }
    const until = this.now() + budgetMs;
    let any = false;
    while (this.todo.length && (!any || this.now() < until)) {
      const { kind, cell, g } = this.todo.shift()!;
      any = changed = true;
      this.held.set(`${kind.id}|${g.frame}|${cell.level}|${cell.at.join()}`, { kind, cell });
      try { this.index.put(cell, kind, [...kind.place!.items(placeContext(kind, cell, g, fields, settings(kind)), cell)]); } catch (e) {
        // One bad cell must not take the picture with it.
        console.error(`'${kind.id}' could not fill cell ${cell.at.join()} of ${g.body}`, e); this.index.put(cell, kind, []);
      }
    }
    return changed;
  }
  private rest = '';
  get idle(): boolean { return !this.todo.length; }
}
