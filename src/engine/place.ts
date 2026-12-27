/** Fills the ground round the eye: which cells of which kind are wanted, and the kinds' `place` for those that are new, in the workers. */
import type { Vec3 } from '../core/camera/frames';
import { direction, faceOf } from '../core/math/cube';
import type { Land } from '../kinds/planet/land/ground/relief';
import type { Fields } from './fields/index';
import { fieldsWith, groundOfCell } from './fields/near';
import type { FieldId } from './fields/index';
import type { ItemIndex } from './things/items';
import { largest } from './level/visible';
import { jobKey, PERHAPS_PX, type JobSource, type Jobs } from './jobs';
import { cellKey, type AnyKind, type Cell, type Item, type PlaceContext, type SettingsSpec, type Tally } from './kind';
import { atOnce } from '../makers/galaxy/slices';
import type { V3 } from '../core/matter/types';
import { cellLevel, chanceIn } from './things/strewn';

/** A world whose ground the eye is near. `eyeM`: from its middle, on the axes that turn with the ground. */
export interface NearGround { body: string; frame: string; radiusM: number; gravity: number; seed: number; eyeM: Vec3; /** How high the ground under the eye lies over the sphere, m; left out: level with it. */ highM?: number; /** What its relief is made from; none: level ground. */ land?: Land }

export { cellLevel };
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
  return byDistance(g, cellM, reachM).map(x => x.cell);
}

function byDistance(g: NearGround, cellM: number, reachM: number) {
  const l = Math.hypot(...g.eyeM), height = l - g.radiusM - (g.highM ?? 0), wide2 = reachM ** 2 - Math.max(height, 0) ** 2;
  if (!(wide2 > 0) || !(l > 0)) return [];
  // Cells wider than the whole world: one has it all, on whichever side the eye is.
  if (cellM > 4 * g.radiusM) return [{ cell: { frame: g.frame, level: 0, at: [0, 0, 0] } as Cell, far: 0 }];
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
  return [...found.values()].filter(x => x.far <= wide).sort((x, y) => x.far - y.far || (x.cell.at.join() < y.cell.at.join() ? -1 : 1));
}
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export const settingsOf = (k: AnyKind, chosen: Readonly<Record<string, unknown>> = {}): Record<string, unknown> =>
  ({ ...Object.fromEntries(Object.entries((k.settings ?? {}) as SettingsSpec).map(([n, s]) => [n, s.default])), ...chosen });

/** What a kind is told about a cell. */
export function placeContext(k: AnyKind, cell: Cell, g: NearGround, fields: Fields, settings: Readonly<Record<string, unknown>>): PlaceContext<any> {
  const id = k.with ?? k.id, { seed, chance } = chanceIn(id, g.seed, cell);
  return { seed, settings, body: { id: g.body, radiusM: g.radiusM, gravity: g.gravity, land: g.land }, fields, chance, chanceIn: c => chanceIn(id, g.seed, c).chance };
}
/** The kinds switched on that make a field this one reads, or a field that such a maker reads. No other kind can change what it places. */
export function fieldSources(kind: AnyKind, on: readonly AnyKind[]): string[] {
  const read = new Set<FieldId>(kind.fields?.reads), sources = new Set<AnyKind>();
  for (const field of read) for (const k of on) for (const maker of [...k.fields?.owns ?? [], ...k.fields?.changes ?? []]) if (maker.field === field) { sources.add(k); maker.reads?.forEach(f => read.add(f)); }
  return on.filter(k => sources.has(k)).map(k => k.id);
}
/** One cell to be filled: all that a worker must know. */
export interface PlaceAsk { whole?: boolean; kind: string; cell: Cell; ground: NearGround; settings: Readonly<Record<string, unknown>>; /** Ids of the kinds whose fields it reads. */ on: readonly string[] }
/** source: medians of the ocean world's landing on Node, 26 Dec: 1 to 140 ms by layer. */
const CELL_TAKES_MS = 100;
// source: twenty times the 15 s that one cell of an old maker was reckoned at.
const CELL_HUNG_MS = 300_000;
/** source: half of the 50 ms that a slice may take; the other half is for the step in hand. */
const REST_MS = 25;
export interface Placed { items: Item<any, any>[] }
export interface Counted extends Tally { at: V3 }

/** The work of placing, as a source of the one queue. The list of kinds is handed in: the engine names none. */
export const placing = (kinds: readonly AnyKind[]): JobSource => {
  const told = (a: PlaceAsk) => {
    const kind = kinds.find(k => k.id === a.kind)!, fields = fieldsWith(kinds.filter(k => a.on.includes(k.id)), groundOfCell(a.ground.land, a.ground.radiusM, a.cell));
    return { place: kind.place!, ctx: { ...placeContext(kind, a.cell, a.ground, fields, a.settings), whole: a.whole } };
  };
  function* count(a: PlaceAsk): Generator<void, { tally: Counted | null }> {
    let since = performance.now();
    const { place, ctx } = told(a), work = place.tally!(ctx, a.cell);
    for (;;) {
      const step = work.next();
      if (step.done) {
        const { dir } = cellMiddle(a.cell, a.ground.radiusM), r = a.ground.radiusM + ctx.fields.at('land.height', { body: a.ground.body, dir, radiusM: a.ground.radiusM });
        return { tally: step.value && { ...step.value, at: [dir[0] * r, dir[1] * r, dir[2] * r] } };
      }
      if (performance.now() - since >= REST_MS) { yield; since = performance.now(); }
    }
  }
  return { id: 'place', jobs: { tally: { estimateMs: CELL_TAKES_MS, hungMs: CELL_HUNG_MS, run: (a: PlaceAsk) => atOnce(count(a)), steps: count }, cell: { estimateMs: CELL_TAKES_MS, hungMs: CELL_HUNG_MS, alone: (a: PlaceAsk) => kinds.find(k => k.id === a.kind)?.alone && a.kind,
    run: (a: PlaceAsk): Placed => { const { place, ctx } = told(a); return { items: [...place.items(ctx, a.cell)] }; },
    *steps(a: PlaceAsk): Generator<void | Placed, Placed> {
      let since = performance.now();
      const { place, ctx } = told(a), items: Placed['items'] = [];
      let sent = 0, share: (() => Placed['items']) | undefined, shares = false;
      for (const next of place.steps?.(ctx, a.cell) ?? place.items(ctx, a.cell)) {
        if (next) { if ('share' in next) { share = () => [...next.share()]; shares = true; } else items.push(next); }
        if (performance.now() - since >= REST_MS) {
          const early = shares ? share?.() ?? [] : items.slice(sent);
          sent = items.length;
          share = undefined;
          yield early.length ? { items: early } : undefined;
          since = performance.now();
        }
      }
      return { items };
    },
  } } };
};

/**
 * `cause`: all that its things follow from besides its own name. `there`: things stand for it in the index; `stale`: they are of an earlier cause and stand until the new ones are made.
 * `made`: they are made for an eye that has not come yet. `far`: 0 under the eye to 1, and 1 more for each eye ahead.
 */
interface Held { some?: Map<number, Placed['items'][number]>; failed?: boolean; tally?: Counted | null; sector?: number; kind: AnyKind; cell: Cell; ask: PlaceAsk; cause: string; there: boolean; stale?: boolean; made?: Item<any, any>[]; far: number; late: boolean }
/** source: exp/near-first (fceff68fa). */
const NEAR_M = 60;
/** Before anything that is not seen yet, behind what is wrong by many pixels: a cell near the eye counts as this many pixels of error. */
const CELL_PX = 6;
const MOST_CELLS = 3000;
const NOWHERE: readonly NearGround[] = [];
const cellPx = (far: number) => far < 1 ? CELL_PX * (1 - 0.9 * far) : 0.8 * PERHAPS_PX / far;

function apparentCell(g: NearGround, cell: Cell, focalPx: number) {
  const { dir, reachM } = cellMiddle(cell, g.radiusM);
  const distanceM = Math.hypot(...dir.map((x, i) => x * (g.radiusM + (g.highM ?? 0)) - g.eyeM[i]!));
  return focalPx * reachM / Math.max(reachM, distanceM);
}

export function closestGround(grounds: NearGround[]): NearGround | null {
  const over = (g: NearGround) => Math.hypot(...g.eyeM) - g.radiusM;
  return grounds.reduce<NearGround | null>((a, g) => !a || over(g) < over(a) ? g : a, null);
}

export class Placer {
  private held = new Map<string, Held>();
  private key = '';
  private waiting = 0;
  private ahead = NOWHERE;
  private first = true;
  omitted = 0;
  tallies = false;
  get holding() { return this.first && !this.idle; }
  constructor(private readonly index: ItemIndex) {}

  /** `kinds`: those switched on. `source`: from `placing`. `clock`: the host's, s: what is put now comes in from here on. `ahead`: grounds as eyes to come are over them, the nearest time first; what stands there is made and kept back until it is near. True: something was placed or taken away. */
  update(kinds: readonly AnyKind[], grounds: readonly NearGround[], settings: (k: AnyKind) => Readonly<Record<string, unknown>>, jobs: () => Jobs, source: JobSource, clock = -Infinity, focalPx = 1, ahead = NOWHERE): boolean {
    // An amount of none asks for nothing: no cell of it is looked at.
    const placed = kinds.filter(k => k.place && settings(k).amount !== 0), on = kinds.map(k => k.id);
    if (!placed.length && !this.held.size) return false;
    let changed = false;
    const least = Math.min(...placed.flatMap(k => k.place!.layers.map(l => l.cellM)), 1e9) / 10, whole = JSON.stringify([placed.map(k => [k.id, settings(k)]), on, [...new Set([...grounds, ...ahead].map(g => JSON.stringify([g.body, g.frame, g.seed, g.radiusM, g.gravity, g.land])))].sort()]);
    // Asked again when the eye has gone a tenth of the narrowest cell.
    const key = JSON.stringify([whole, focalPx, grounds.map(g => g.eyeM.map(x => Math.round(x / least)))]);
    if (key !== this.key || ahead !== this.ahead) {
      this.ahead = ahead;
      const want = new Map<string, Held>();
      for (const kind of placed) {
        const chosen = settings(kind), reads = fieldSources(kind, kinds), revision = import.meta.env.DEV ? (kind as JobSource).revision : undefined;
        [...grounds, ...ahead].forEach((g, nth) => {
        const cause = JSON.stringify([g.body, g.frame, g.seed, g.radiusM, g.gravity, g.land, chosen, reads, revision]);
        kind.place!.layers.forEach((l, layer) => {
        if (l.applies && !l.applies(g.land)) return;
        const eye = faceOf(g.eyeM), heightM = Math.max(0, Math.hypot(...g.eyeM) - g.radiusM - (g.highM ?? 0));
        for (const { cell: c, far } of byDistance(g, l.cellM, l.reachM)) {
          const cell: Cell = { ...c, layer }, name = `${kind.id}|${cellKey(cell)}`, had = this.held.get(name);
          if (want.has(name)) continue;
          const n = 2 ** c.level, x = (eye.u + 1) * n / 2, y = (eye.v + 1) * n / 2;
          const under = c.at[0] === eye.face && c.at[1] === Math.floor(x) && c.at[2] === Math.floor(y);
          const distanceM = Math.hypot(Math.max(l.fromM ?? 0, far, 0), heightM);
          const rank = under && !l.fromM ? 0 : 1 - 0.5 * l.cellM / (distanceM + l.cellM);
          const sector = under || c.at[0] !== eye.face ? undefined : 0.5 + Math.atan2(c.at[2] + 0.5 - y, c.at[1] + 0.5 - x) / (2 * Math.PI);
          const same = had?.cause === cause, ask: PlaceAsk = same ? had!.ask : {
            kind: kind.id, cell, whole: true, ...import.meta.env.DEV && { revision },
            ground: { ...g, eyeM: [0, 0, 0], highM: undefined }, settings: chosen, on: reads,
          };
          const stood = had?.there || !!had?.some && !same;
          want.set(name, { kind, sector, cell, cause, there: stood, stale: stood && (!same || had?.stale), some: same ? had!.some : undefined, made: same ? had!.made : undefined, tally: same ? had!.tally : undefined, far: rank + Math.max(0, nth + 1 - grounds.length), late: !kind.place!.steps && (distanceM > NEAR_M || nth >= grounds.length), ask });
        }
      }); }); }
      this.omitted = Math.max(0, want.size - MOST_CELLS);
      let list = [...want];
      if (this.omitted) {
        const byFrame = new Map([...ahead, ...grounds].map(g => [g.frame, g]));
        const all = list.map(entry => {
          const [key, { cell }] = entry;
          return { key, entry, radiusPx: apparentCell(byFrame.get(cell.frame)!, cell, focalPx) };
        });
        list = largest(all, MOST_CELLS, new Set(this.held.keys())).map(x => x.entry);
      }
      list.sort((a, b) => a[1].far - b[1].far || (a[0] < b[0] ? -1 : 1));
      const next = new Map(list);
      if (!list.some(([, h]) => h.there)) this.first = true;
      for (const [name, h] of this.held) if (!next.has(name) && (h.there || h.some)) { this.index.drop(h.cell, h.kind); changed = true; }
      if (this.waiting || next.size) jobs().retain(source, new Set(list.flatMap(([, h]) => [jobKey(source, 'cell', h.ask), ...this.tallies && !h.there ? [jobKey(source, 'tally', h.ask)] : []])));
      this.held = next; this.key = key;
    }
    const open = [...this.held.values()].filter(h => (!h.there || h.stale) && !(h.made && h.far >= 1));
    this.waiting = 0;
    let coming = 0;
    if (!open.length) { this.first = false; return changed; }
    const queue = jobs(), came = new Map<string, Partial<Placed & { tally: Counted | null }>>(), early = new Map<string, Placed['items']>();
    for (const d of queue.take<Partial<Placed & { tally: Counted | null }>>(source, Infinity)) {
      if (d.part) early.set(d.key, [...early.get(d.key) ?? [], ...d.made.items!]); else came.set(d.key, d.made);
    }
    for (const h of open) {
      const name = jobKey(source, 'cell', h.ask), made = h.made ?? came.get(name)?.items;
      if (!made) {
        h.failed ||= queue.hopeless(name);
        queue.ask(source, 'cell', h.ask, cellPx(h.far), h.sector, h.late);
        if (h.far < 1) { this.waiting++; if (!h.failed) coming++; }
        const some = early.get(name);
        if (some && h.far < 1 && !h.there) {
          h.some ??= new Map();
          for (const item of some) h.some.set(item.n, item);
          this.index.put(h.cell, h.kind, [...h.some.values()], this.first ? -Infinity : clock, h.ask.ground.seed);
          changed = true;
        }
        if (this.tallies && !h.there && h.far < 1 && h.kind.place!.tally) {
          const tallied = jobKey(source, 'tally', h.ask), got = came.get(tallied)?.tally;
          if (got !== undefined) { h.tally = got; changed = true; }
          else if (h.tally === undefined && !queue.hopeless(tallied)) queue.ask(source, 'tally', h.ask, CELL_PX + cellPx(h.far), h.sector);
        }
        continue;
      }
      h.failed = false;
      if (h.far >= 1) { h.made = made; continue; }
      h.made = undefined;
      this.index.put(h.cell, h.kind, made, this.first || h.stale || h.some ? -Infinity : clock, h.ask.ground.seed);
      h.there = changed = true;
      h.stale = false;
      h.some = undefined;
    }
    queue.begin(source);
    if (!coming) this.first = false;
    return changed;
  }
  /** The filled cells of one layer of a kind on one ground. */
  filled(kind: AnyKind, layer: number, frame: string): Cell[] { return [...this.held.values()].filter(h => h.there && h.kind === kind && h.cell.layer === layer && h.cell.frame === frame).map(h => h.cell); }
  standIns(): { kind: AnyKind; cell: Cell; tally: Counted }[] {
    return [...this.held.values()].flatMap(h => {
      if (h.there || h.far >= 1 || !h.tally) return [];
      const stand = [...h.some?.values() ?? []].reduce((n, item) => n + (h.kind.place!.counts?.(item) ?? 1), 0);
      return h.tally.count - stand >= 1 ? [{ kind: h.kind, cell: h.cell, tally: { ...h.tally, count: h.tally.count - stand } }] : [];
    });
  }
  /** Someone else took a cell's things away: they are placed again. */
  forget(cell: Cell, kind: AnyKind): void { if (this.held.delete(`${kind.id}|${cellKey(cell)}`)) this.key = ''; }
  /** Every cell that is wanted has its things. */
  get missing() { return this.waiting; }
  get idle(): boolean { return !this.waiting; }
}
