import { altitudeOver, figureRiseM, placedOver } from '../../../makers/land/planet-sites/land/ground/datum-radius';
import { unit } from '../../../core/math/vec';
import type { UnitInterval } from '../../../core/units';
import { each } from '../../../core/math/geometry/components';
import { profileMs } from '../../../core/tape/profile';
import { Going } from '../../../core/workers/going';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { direction, faceOf } from '../../../core/math/geometry/cube';
import type { Land } from '../../../makers/land/planet-sites/land/ground/relief';
import type { Fields } from '../fields/index';
import { fieldsWith, groundOfCell, whenRead } from '../fields/near';
import type { FieldId } from '../fields/index';
import type { ItemIndex } from './items';
import { largest } from '../level/visible';
import { sphereInView } from '../level/choose';
import { SIDES, type Side } from '../level/gives-way';
import { jobKey, recordText, PERHAPS_PX, type JobSource, type Jobs, type Opened } from '../jobs/queue';
import { cellKey, type AnyKind, type Cell, type PlaceContext, type SettingsSpec, type SettingsOf, type Tally } from './kind';
import type { Item } from '../../../makers/shared/records/things';
import { atOnce } from '../../../makers/cosmos/galaxy/slices';
import type { Vector3 } from '../../../core/physics/matter/types';
import { cellLevel, chanceIn } from './ground/strewn';
import type { PlaceTerrain } from '../fields/terrain';

export interface NearGround { body: string; frame: string; radiusM: number; gravity: number; seed: number; eyeM: Vec3; highM?: number; land?: Land; air?: boolean; view?: GroundPicture; early?: true; terrain?: PlaceTerrain }
export interface GroundPicture { axes: readonly Vector3[]; width: number; height: number }

export { cellLevel };
export function cellMiddle(c: Cell, radiusM: number): { dir: Vector3; reachM: number } {
  const n = 2 ** c.level, at = (i: number) => 2 * i / n - 1, dir = direction(c.at[0], at(c.at[1] + 0.5), at(c.at[2] + 0.5));
  const far = Math.max(...[0, 1].flatMap(i => [0, 1].map(j => { const d = direction(c.at[0], at(c.at[1] + i), at(c.at[2] + j));
  return Math.hypot(d[0] - dir[0], d[1] - dir[1], d[2] - dir[2]); })));
  return { dir, reachM: far * radiusM };
}
export const inCell = (c: Cell, u: UnitInterval, v: UnitInterval): Vector3 => { const n = 2 ** c.level;
return direction(c.at[0], 2 * (c.at[1] + u) / n - 1, 2 * (c.at[2] + v) / n - 1); };

export function cellsRound(g: NearGround, cellM: number, reachM: number): Cell[] {
  return byDistance(g, cellM, reachM).map(x => x.cell);
}

function byDistance(g: NearGround, cellM: number, reachM: number) {
  const l = Math.hypot(...g.eyeM), height = l - g.radiusM - (g.highM ?? 0), wide2 = reachM ** 2 - Math.max(height, 0) ** 2;
  if (!(wide2 > 0) || !(l > 0)) return [];
  if (cellM > 4 * g.radiusM) return [{ cell: { frame: g.frame, level: 0, at: [0, 0, 0] } as Cell, far: 0 }];
  const up = g.eyeM.map(x => x / l) as Vec3, wide = Math.min(Math.sqrt(wide2), g.radiusM), level = cellLevel(g.radiusM, cellM), n = 2 ** level;
  const side: Vector3 = Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], e1 = cross(side, up), k = 1 / Math.hypot(...e1), a = each(i => e1[i]! * k), b = cross(up, a);
  const step = 0.3 * 2 * g.radiusM / n, most = Math.ceil((wide + 2 * g.radiusM / n) / step), found = new Map<string, { cell: Cell; far: number }>();
  for (let i = -most; i <= most; i++) for (let j = -most; j <= most; j++) {
    const { face, u, v } = faceOf(each(x => up[x]! * g.radiusM + (a[x]! * i + b[x]! * j) * step)),
      at = (x: number) => Math.min(n - 1, Math.floor((x + 1) / 2 * n)),
      key = `${face},${at(u)},${at(v)}`;
    if (found.has(key)) continue;
    const cell: Cell = { frame: g.frame, level, at: [face, at(u), at(v)] }, m = cellMiddle(cell, g.radiusM);
    found.set(key, { cell, far: Math.hypot(...m.dir.map((x, q) => (x - up[q]!) * g.radiusM)) - m.reachM });
  }
  return [...found.values()].filter(x => x.far <= wide).sort((x, y) => x.far - y.far || (x.cell.at.join() < y.cell.at.join() ? -1 : 1));
}
const cross = (a: Vector3, b: Vector3): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export const settingsOf = (k: AnyKind, chosen: Readonly<Record<string, unknown>> = {}): Record<string, unknown> =>
  ({ ...Object.fromEntries(Object.entries((k.settings ?? {}) as SettingsSpec).map(([n, s]) => [n, s.default])), ...chosen });

export function placeContext<T extends SettingsSpec>(k: AnyKind & { settings?: T }, cell: Cell, g: NearGround,
  fields: Fields, settings: Readonly<Record<string, unknown>>): PlaceContext<SettingsOf<T>> {
  const id = k.with ?? k.id, { seed, chance } = chanceIn(id, g.seed, cell);
  return { seed, settings: settings as SettingsOf<T>, body: { id: g.body, radiusM: g.radiusM, gravity: g.gravity, land: g.land, terrain: g.terrain, air: g.air }, fields, chance, chanceIn: c => chanceIn(id, g.seed, c).chance };
}
export function fieldSources(kind: AnyKind, on: readonly AnyKind[]): string[] {
  const read = new Set<FieldId>(kind.fields?.reads), sources = new Set<AnyKind>();
  for (const field of read) for (const k of on) for (const maker of [...k.fields?.owns ?? [], ...k.fields?.changes ?? []]) if (maker.field === field) {
    sources.add(k);
    maker.reads?.forEach(f => read.add(f));
  }
  return on.filter(k => sources.has(k)).map(k => k.id);
}
export interface PlaceAsk extends Pick<PlaceContext, 'whole' | 'forContact'> {
  kind: string; cell: Cell; ground: NearGround; settings: Readonly<Record<string, unknown>>; on: readonly string[]; terrain?: PlaceTerrain;
}
const placeKeys = new WeakMap<PlaceAsk, string>();
function placeKey(ask: PlaceAsk): string {
  if (!ask.terrain) return recordText(ask);
  const had = placeKeys.get(ask);
  if (had !== undefined) return had;
  const { terrain: omitted, ...identity } = ask;
  const key = recordText(identity);
  placeKeys.set(ask, key);
  return key;
}
/** source: medians of the ocean world's landing on Node, 26 Dec: 1 to 140 ms by layer. */
const CELL_TAKES_MS = 100;
// source: twenty times the 15 s that one cell of an old maker was reckoned at.
const CELL_HUNG_MS = 300_000;
/** source: half of the 50 ms that a slice may take; the other half is for the step in hand. */
const REST_MS = 25;
export interface Placed extends Opened { items: Item<object, object>[] }
function placed(kind: AnyKind, items: Placed['items']): Placed {
  const opened = kind.scene && [...new Set(items.flatMap(({ data }) => kind.scene!(data) ?? []))];
  return { items, ...opened?.length && { opened } };
}
export interface Counted extends Tally { at: Vector3 }

export const placing = (kinds: readonly AnyKind[], nowMs = profileMs): JobSource => {
  const told = (a: PlaceAsk) => {
    const kind = kinds.find(k => k.id === a.kind)!, { land, radiusM, body: id, gravity } = a.ground;
    const page = () => groundOfCell(land, radiusM, a.cell, a.terrain);
    const early = !!land?.planet && kind.place!.layers[a.cell.layer ?? 0]!.early?.({ id, radiusM, gravity, land }, a.cell);
    const fields = fieldsWith(kinds.filter(k => a.on.includes(k.id)), early ? whenRead(page) : page());
    return { kind, place: kind.place!, ctx: { ...placeContext(kind, a.cell, { ...a.ground, terrain: a.terrain }, fields, a.settings), whole: a.whole, forContact: a.forContact } };
  };
  function* count(a: PlaceAsk): Generator<void, { tally: Counted | null }> {
    let since = nowMs();
    const { place, ctx } = told(a), work = place.tally!(ctx, a.cell);
    for (;;) {
      const step = work.next();
      if (step.done) {
        if (!step.value) return { tally: null };
        const { dir } = cellMiddle(a.cell, a.ground.radiusM), reliefM = ctx.fields.at('land.relief', { body: a.ground.body, dir, radiusM: a.ground.radiusM });
        return { tally: { ...step.value, at: placedOver(a.ground, [...dir], reliefM) } };
      }
      if (nowMs() - since >= REST_MS) { yield; since = nowMs(); }
    }
  }
  return { id: 'place', jobs: { tally: {
    // source: Node seed 1 A1, 0.17 to 3.51 ms per count over deep water, before worker measurements.
    estimateMs: 1, keep: 'tally-2', remember: true, shared: 'terrain', key: placeKey,
    hungMs: CELL_HUNG_MS,
    run: (a: PlaceAsk) => atOnce(count(a)),
    steps: count }, cell: { estimateMs: CELL_TAKES_MS, keep: 'cell-3', remember: true, shared: 'terrain', key: placeKey, hungMs: CELL_HUNG_MS, alone: (a: PlaceAsk) => kinds.find(k => k.id === a.kind)?.alone && a.kind,
    run: (a: PlaceAsk): Placed => { const { kind, place, ctx } = told(a); return placed(kind, [...place.items(ctx, a.cell)]); },
    *steps(a: PlaceAsk): Generator<void | Placed, Placed> {
      let since = nowMs();
      const { kind, place, ctx } = told(a), items: Placed['items'] = [];
      let sent = 0, share: (() => Placed['items']) | undefined, shares = false, waits = false;
      for (const next of place.steps?.(ctx, a.cell) ?? place.items(ctx, a.cell)) {
        if (next) { if ('share' in next) { share = () => [...next.share()]; waits = !shares; shares = true; } else items.push(next); }
        if (waits || nowMs() - since >= REST_MS) {
          waits = false;
          const early = shares ? share?.() ?? [] : items.slice(sent);
          sent = items.length;
          share = undefined;
          yield early.length ? placed(kind, early) : undefined;
          since = nowMs();
        }
      }
      return placed(kind, items);
    },
  } } };
};

interface Held {
  some?: Map<number, Placed['items'][number]>;
  failed?: boolean;
  tally?: Counted | null;
  sector?: number;
  kind: AnyKind;
  cell: Cell;
  ask: PlaceAsk;
  key?: string;
  cause: string;
  there: boolean;
  stale?: boolean;
  made?: Item<object, object>[];
  shows: boolean;
  radiusPx: number;
  offPx: number;
  local?: true;
  far: number;
  late: boolean }
/** source: exp/near-first (fceff68fa). */
const NEAR_M = 60;

// source: ESTIMATE, a layer reaches as far as its things still stand a pixel high, through a lens of 800 pixels to the radian
const PIXEL_AT_REACH = 1 / 800;
export const MOST_CELLS = 3000;
// source: OURS, a cell costs some hundredths of a millisecond, so this many stay well under one
const CELLS_A_STEP = 16;
const NOWHERE: readonly NearGround[] = [];
function levelOver(g: Pick<NearGround, 'radiusM' | 'land' | 'eyeM' | 'highM'>): (dir: readonly [number, number, number]) => number {
  const { radiusM, land } = g, here = figureRiseM(land?.datum, radiusM, unit([...g.eyeM]));
  return dir => radiusM + (g.highM ?? here) + figureRiseM(land?.datum, radiusM, [...dir]) - here;
}
// source: ESTIMATE, a tree that stands on the edge of a cell reaches this far beyond it and above it
const TREE_M = 30;
// source: the same as BESIDE_PX of session/things/wishes.ts, after all that shows
const BESIDE_PX = 0.9;
// source: OURS, an eye that turns by a twentieth of a radian has the cells of its picture chosen anew
const TURNS = 20;

function inPicture(g: NearGround, cell: Cell, focalPx: number): boolean {
  const { view, eyeM, radiusM } = g;
  if (!view) return true;
  const { dir, reachM } = cellMiddle(cell, radiusM), standsM = levelOver(g)(dir), to = dir.map((x, i) => x * standsM - eyeM[i]!);
  const [right, down, back] = view.axes.map(axis => axis[0] * to[0]! + axis[1] * to[1]! + axis[2] * to[2]!);
  return sphereInView([right!, down!, back!], reachM + TREE_M, view, focalPx);
}

function apparentCell(g: NearGround, cell: Cell, focalPx: number, fromM = 0) {
  const { dir, reachM } = cellMiddle(cell, g.radiusM);
  const standsM = levelOver(g)(dir), distanceM = Math.hypot(...dir.map((x, i) => x * standsM - g.eyeM[i]!));
  return focalPx * reachM / Math.max(reachM, distanceM, fromM);
}

export function closestGround(grounds: NearGround[]): NearGround | null {
  const over = (g: NearGround) => altitudeOver(g, [...g.eyeM]);
  return grounds.reduce<NearGround | null>((a, g) => !a || over(g) < over(a) ? g : a, null);
}

const keyOf = (source: JobSource, h: Held) => h.key ??= jobKey(source, 'cell', h.ask);

export class Placer {
  private held = new Map<string, Held>();
  private key = '';
  private waiting = 0;
  private ahead = NOWHERE;
  private first = true;
  omitted = 0;
  tallies = false;
  get wished(): ReadonlySet<AnyKind> { return new Set(Array.from(this.held.values(), ({ kind }) => kind)); }
  private waits = new Map<string, readonly Side[]>();
  get awaiting(): ReadonlyMap<string, readonly Side[]> { return this.waits; }
  private readonly middles = new WeakMap<Cell, ReturnType<typeof cellMiddle>>();
  private middleOf({ cell, ask }: Held) {
    let middle = this.middles.get(cell);
    if (!middle) this.middles.set(cell, middle = cellMiddle(cell, ask.ground.radiusM));
    return middle;
  }
  private overlaps(a: Held, b: Held): boolean {
    if (a.cell.frame !== b.cell.frame) return false;
    const one = this.middleOf(a), other = this.middleOf(b), { radiusM } = a.ask.ground;
    return Math.hypot(...one.dir.map((x, i) => (x - other.dir[i]!) * radiusM)) < one.reachM + other.reachM;
  }
  private await(): boolean {
    const late = [...this.held.values()].filter(h => !h.there && h.far < 1), out = new Map<string, readonly Side[]>();
    if (late.length) for (const [name, h] of this.held) {
      const ways = h.kind.place!.layers[h.cell.layer ?? 0]!.givesWay;
      if (!ways || !h.there && !h.some) continue;
      const sides = SIDES.filter(side => ways[side]?.some(({ kind, layers }) => late.some(l => l !== h && l.kind.id === kind && (!layers || layers.includes(l.cell.layer ?? 0)) && this.overlaps(h, l))));
      if (sides.length) out.set(name, sides);
    }
    const before = this.waits;
    if (out.size === before.size && [...out].every(([name, sides]) => before.get(name)?.join() === sides.join())) return false;
    this.waits = out;
    this.index.hold(new Set(out.keys()));
    return true;
  }
  get holding() { return this.first && !this.idle; }
  constructor(private readonly index: ItemIndex, private readonly wake: () => void = () => {}) {}

  private readonly going = new Going<boolean>(() => this.wake());
  update(...asked: Parameters<Placer['steps']>): boolean {
    const before = this.going.open && this.going.go(Infinity)!.value;
    return atOnce(this.steps(...asked)) || before;
  }

  // source: OURS, a choice of cells that takes longer than its share of a picture goes on beside the next ones, and the things already placed stand meanwhile
  updateWithin(ms: number, ...asked: Parameters<Placer['steps']>): boolean | undefined {
    if (!this.going.open) this.going.begin(this.steps(...asked));
    return this.going.go(ms)?.value;
  }

  private *steps(
    kinds: readonly AnyKind[],
    grounds: readonly NearGround[],
    settings: (k: AnyKind, ground: NearGround) => Readonly<Record<string, unknown>> | undefined,
    jobs: () => Pick<Jobs, 'take' | 'hopeless' | 'begin' | 'retain' | 'ask'>,
    source: JobSource,
    focalPx = 1,
    ahead = NOWHERE
  ): Generator<void, boolean> {
    const worlds = [...grounds, ...ahead].map(ground => {
      const choices = new Map(kinds.flatMap(kind => {
        const chosen = settings(kind, ground);
        return chosen === undefined ? [] : [[kind, chosen] as const];
      }));
      return { ground, choices };
    });
    const placed = kinds.filter(k => k.place && worlds.some(({ choices }) => choices.has(k) && choices.get(k)!.amount !== 0));
    if (!placed.length && !this.held.size) return false;
    let changed = false;
    const least = Math.min(...placed.flatMap(k => k.place!.layers.map(l => l.cellM)), 1e9) / 10,
      whole = JSON.stringify([
        kinds.map(k => k.id),
        [...new Set(worlds.map(({ ground: g, choices }) => JSON.stringify([
          g.body, g.frame, g.seed, g.radiusM, g.gravity, g.land, [...choices].map(([kind, chosen]) => [kind.id, chosen]),
        ])))].sort()
      ]);
    const key = JSON.stringify([whole, focalPx, grounds.map(g => [
      g.early, g.terrain && 'seasonal' in g.terrain, g.highM, g.view?.width, g.view?.height,
      ...g.eyeM.map(x => Math.round(x / least)), ...g.view?.axes.flatMap(axis => axis.map(x => Math.round(x * TURNS))) ?? [],
    ])]);
    if (key !== this.key || ahead !== this.ahead) {
      this.ahead = ahead;
      const want = new Map<string, Held>();
      for (const kind of placed) {
        const revision = import.meta.env.DEV ? (kind as JobSource).revision : undefined;
        for (const [nth, { ground: g, choices }] of worlds.entries()) {
        const chosen = choices.get(kind);
        if (!chosen || chosen.amount === 0) continue;
        const reads = fieldSources(kind, [...choices.keys()]);
        const cause = JSON.stringify([g.body, g.frame, g.seed, g.radiusM, g.gravity, g.land, chosen, reads, revision]);
        for (const [layer, l] of kind.place!.layers.entries()) {
        const terrain = l.local && g.terrain && (l.local === 'relief' || 'seasonal' in g.terrain) ? g.terrain : undefined;
        if (l.applies && !l.applies(g.land) || g.early && !terrain && !l.early) continue;
        const body = { id: g.body, radiusM: g.radiusM, gravity: g.gravity, land: g.land };
        const eye = faceOf(g.eyeM), heightM = Math.max(0, Math.hypot(...g.eyeM) - g.radiusM - (g.highM ?? 0));
        for (const { cell: c, far } of byDistance(g, l.cellM, l.reachM)) {
          const cell: Cell = { ...c, layer }, name = `${kind.id}|${cellKey(cell)}`, had = this.held.get(name);
          if (want.has(name) || g.early && !terrain && !l.early?.(body, cell)) continue;
          if (want.size % CELLS_A_STEP === 0) yield;
          const n = 2 ** c.level, x = (eye.u + 1) * n / 2, y = (eye.v + 1) * n / 2;
          const under = c.at[0] === eye.face && c.at[1] === Math.floor(x) && c.at[2] === Math.floor(y);
          const distanceM = Math.hypot(Math.max(l.fromM ?? 0, far, 0), heightM);
          const rank = under && !l.fromM ? 0 : 1 - 0.5 * l.cellM / (distanceM + l.cellM);
          const sector = under || c.at[0] !== eye.face ? undefined : 0.5 + Math.atan2(c.at[2] + 0.5 - y, c.at[1] + 0.5 - x) / (2 * Math.PI);
          const same = had?.cause === cause, ask: PlaceAsk = same ? had!.ask : {
            kind: kind.id, cell, whole: true, ...import.meta.env.DEV && { revision },
            ground: { ...g, eyeM: [0, 0, 0], highM: undefined, view: undefined, early: undefined, terrain: undefined },
            settings: chosen, on: reads, ...terrain && { terrain },
          };
          const radiusPx = apparentCell(g, cell, focalPx, l.fromM);
          const stood = had?.there || !!had?.some && !same;
          want.set(
            name,
            {
              kind,
              sector,
              cell,
              cause,
              there: stood,
              stale: stood && (!same || had?.stale),
              some: same ? had!.some : undefined,
              made: same ? had!.made : undefined,
              tally: same ? had!.tally : undefined,
              shows: inPicture(g, cell, focalPx),
              radiusPx,
              offPx: Math.min(radiusPx, focalPx * PIXEL_AT_REACH * (l.goneM ?? l.reachM) / Math.max(distanceM, cellMiddle(cell, g.radiusM).reachM)),
              ...l.local && { local: true },
              far: rank + Math.max(0, nth + 1 - grounds.length),
              late: !kind.place!.steps && (distanceM > NEAR_M || nth >= grounds.length),
              ask, key: same ? had!.key : undefined }
          );
        }
      } } }
      yield;
      this.omitted = Math.max(0, want.size - MOST_CELLS);
      let list = [...want];
      if (this.omitted) {
        const all = list.map(entry => ({ key: entry[0], entry, radiusPx: entry[1].radiusPx }));
        list = largest(all, MOST_CELLS, new Set(this.held.keys())).map(x => x.entry);
      }
      list.sort((a, b) => a[1].far - b[1].far || (a[0] < b[0] ? -1 : 1));
      const next = new Map(list), wanted = new Set<string>();
      for (const [n, [, h]] of list.entries()) {
        if (n % CELLS_A_STEP === CELLS_A_STEP - 1) yield;
        wanted.add(keyOf(source, h));
        if (this.tallies && !h.there) wanted.add(jobKey(source, 'tally', h.ask));
      }
      if (!list.some(([, h]) => h.there)) this.first = true;
      for (const [name, h] of this.held) if (!next.has(name) && (h.there || h.some)) { this.index.drop(h.cell, h.kind); changed = true; }
      if (this.waiting || next.size) jobs().retain(source, wanted);
      this.held = next; this.key = key;
    }
    const open = [...this.held.values()].filter(h => (!h.there || h.stale) && !(h.made && h.far >= 1));
    let coming = 0, waiting = 0;
    if (!open.length) { this.waiting = 0; this.first = false; return this.await() || changed; }
    const queue = jobs(), came = new Map<string, Partial<Placed & { tally: Counted | null }>>(), early = new Map<string, Placed['items']>();
    for (const d of queue.take<Partial<Placed & { tally: Counted | null }>>(source, Infinity)) {
      if (d.part) early.set(d.key, [...early.get(d.key) ?? [], ...d.made.items!]); else came.set(d.key, d.made);
    }
    for (const [n, h] of open.entries()) {
      if (n % CELLS_A_STEP === CELLS_A_STEP - 1) yield;
      const name = keyOf(source, h), made = h.made ?? came.get(name)?.items;
      if (!made) {
        h.failed ||= queue.hopeless(name);
        const visible = h.far < 1;
        const priority = h.shows || h.local ? h.offPx : BESIDE_PX * h.offPx / (h.offPx + focalPx);
        queue.ask(source, 'cell', h.ask, visible ? priority : 0.8 * PERHAPS_PX / h.far, h.sector, h.late, visible && h.shows);
        if (h.far < 1) { waiting++; if (!h.failed) coming++; }
        const some = early.get(name);
        if (some && h.far < 1 && !h.there) {
          h.some ??= new Map();
          for (const item of some) h.some.set(item.n, item);
          this.index.put(h.cell, h.kind, [...h.some.values()], h.ask.ground.seed);
          changed = true;
        }
        if (this.tallies && !h.there && h.far < 1 && h.kind.place!.tally) {
          const tallied = jobKey(source, 'tally', h.ask), got = came.get(tallied)?.tally;
          if (got !== undefined) { h.tally = got; changed = true; }
          else if (h.tally === undefined && !queue.hopeless(tallied)) queue.ask(source, 'tally', h.ask, priority, h.sector, false, h.shows);
        }
        continue;
      }
      h.failed = false;
      if (h.far >= 1) { h.made = made; continue; }
      h.made = undefined;
      this.index.put(h.cell, h.kind, made, h.ask.ground.seed);
      h.there = changed = true;
      h.stale = false;
      h.some = undefined;
    }
    this.waiting = waiting;
    queue.begin(source);
    if (!coming) this.first = false;
    return this.await() || changed;
  }
  filled(kind: AnyKind, layer: number, frame: string): Cell[] {
    return [...this.held.values()].filter(h => h.there && h.kind === kind && h.cell.layer === layer && h.cell.frame === frame).map(h => h.cell);
  }
  standIns(): { kind: AnyKind; cell: Cell; tally: Counted }[] {
    return [...this.held.values()].flatMap(h => {
      if (h.there || h.far >= 1 || !h.tally) return [];
      const stand = [...h.some?.values() ?? []].reduce((n, item) => n + (h.kind.place!.counts?.(item) ?? 1), 0);
      return h.tally.count - stand >= 1 ? [{ kind: h.kind, cell: h.cell, tally: { ...h.tally, count: h.tally.count - stand } }] : [];
    });
  }
  forget(cell: Cell, kind: AnyKind): void {
    if (this.going.open) this.going.go(Infinity);
    if (this.held.delete(`${kind.id}|${cellKey(cell)}`)) this.key = '';
  }
  get missing() { return this.waiting; }
  get idle(): boolean { return !this.waiting; }
}
