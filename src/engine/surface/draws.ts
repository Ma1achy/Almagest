import { largest } from '../visible';
/**
 * From things to draws: which runs of a thing's pieces go with which mesh, at which level, for the eye and for the sun view. What a better level needs is asked for here.
 */
import type { Builds } from '../builds';
import { choose, DETAIL_STEP, type LevelChoice } from '../choose';
import { decision, previous, type Decision } from './decisions';
import type { Seen } from '../items';
import { jobKey, type Jobs } from '../jobs';
import type { AnyKind, Level, LevelMesh, Made } from '../kind';
import type { V3 } from '../../core/matter-types';
import { around, type Box } from './frame';
import type { Region } from './cluster-levels';
import { measuredM } from './measure';
import type { MadeAt, Resident, Residents } from './residents';

/** Nearest distance drawn, m. Reversed depth in 32 bits keeps its precision however far. */
export const NEAR_M = 0.02;
/** Corners in one submission, and in one picture for each of the two passes that draw them: nearer things first, the rest is left out and counted. */
export const PART_CORNERS = 2e6, MOST_CORNERS = 2.4e7;

// source: triangleTarget in reduce.ts, one triangle per pixel, within the submission limit.
export const pictureCorners = ({ width, height }: { width: number; height: number }) =>
  Math.min(MOST_CORNERS, 3 * width * height);

/** A run of pieces of one thing in one mesh at one level. `mesh`: 0 the level's own, then those of its `more`. */
export interface Draw { region?: number; decision?: Decision; nextPx?: number; seen: Seen; resident: Resident; made: MadeAt | null; level: number; mesh: number; corners: number; box: Box | null; first: number; count: number }
/** A thing, or a run of its pieces, as if it were one. */
interface Part extends Seen { region?: number; first: number; count: number; mesh: number }

export const cornersOf = (x: Draw): number => each(x) * x.count;
/** Corners of one piece. */
export const each = (x: Pick<Draw, 'made' | 'corners'>): number => x.made ? x.made.corners || (x.corners ? Math.min(x.corners, x.made.index) : x.made.index) : x.corners;
/** What the shader is told of a draw apart from its pieces: draws alike in this share one entry. */
export const levelKey = (x: Draw): string => `${x.level} ${x.mesh} ${x.made?.wordsAt ?? 0}`;
const meshOf = (l: Level<any>, mesh: number): LevelMesh => mesh ? l.more![mesh - 1]! : l;

/** Its groups, each with its own place and size; for a thing that is decided as a whole, one part for each run of a mesh. */
export function parts(s: Seen, whole: boolean, regions?: readonly Region[]): Part[] {
  const { item } = s.entry, out: Part[] = [], size = item.size ?? 1;
  if (!item.groups && !regions) return [{ ...s, first: 0, count: item.pieces?.length ?? 1, mesh: 0 }];
  let first = 0;
  const range = s.entry.kind.rangeM?.(item.data);
  for (const [index, g] of (regions ?? item.groups!).entries()) {
    const mesh = 'mesh' in g ? g.mesh ?? 0 : 0, count = regions ? 1 : g.count, last = out[out.length - 1];
    if (whole && last?.mesh === mesh) last.count += count;
    else if (whole) out.push({ ...s, first, count, mesh });
    else {
      const at = s.at.map((x, i) => x + size * (s.axes[0][i]! * g.at[0] + s.axes[1][i]! * g.at[1] + s.axes[2][i]! * g.at[2])) as unknown as V3, originM = Math.hypot(...at), reachM = g.reachM * size;
      if (!range || originM + reachM > range[0] && originM - reachM < range[1]) out.push({ ...s, entry: { ...s.entry, reachM }, at, originM, distM: Math.max(range?.[0] ?? 0, originM - reachM), first, count, mesh, region: regions ? index : undefined });
    }
    if (!regions) first += count;
  }
  return out;
}

/** How large a thing or a part of it is in the picture: half its width over its distance. */
export const sizeOf = (s: Pick<Seen, 'entry' | 'distM'>): number => s.entry.reachM / Math.max(s.distM, NEAR_M);
/** What found no room in the pool: of what size it was, and how many words it has. It is asked for again when it is seen larger, or when as much as it needs has become free since. */
export class Refused {
  private readonly of = new Map<string, { size: number; until: number }>();
  constructor(private readonly free: () => number) {}
  add(name: string, size: number, words: number): void { this.of.set(name, { size, until: this.free() + words }); }
  has(name: string, size: number): boolean {
    const r = this.of.get(name); if (!r) return false;
    if (size <= LARGER * r.size && this.free() < r.until) return true;
    this.of.delete(name); return false;
  }
}
const LARGER = 1.3;

export class Chooser {
  /** Better levels that are still to come, this picture. */
  waiting = 0;
  constructor(private readonly residents: Residents, private readonly jobs: () => Jobs, private readonly builds: Builds, private readonly noRoom: Refused) {}
  /** How large each thing is that work is asked for: by that it finds its room when it comes. */
  readonly asked = new Map<string, number>();

  private inputOf(kind: AnyKind, job: string, data: unknown): unknown { return kind.jobs![job]!.of?.(data) ?? data; }
  private nameOf(kind: AnyKind, job: string, data: unknown): string { return jobKey(kind, job, this.inputOf(kind, job, data)); }

  private schedule(kind: AnyKind, data: unknown, job: string, size: number, priority: number) {
    const name = this.nameOf(kind, job, data);
    if (this.residents.has(name)) return true;
    if (this.noRoom.has(name, size) || this.jobs().hopeless(name)) return false;
    if (!this.asked.has(name)) this.waiting++;
    this.asked.set(name, Math.max(size, this.asked.get(name) ?? 0));
    this.jobs().ask(kind, job, this.inputOf(kind, job, data), priority);
    return false;
  }

  takeWork(wanted: readonly Seen[], asked: ReadonlyMap<string, number>, told: Set<string>, bytes: number): void {
    for (const k of new Set(wanted.map(x => x.entry.kind))) if (k.jobs) for (const m of this.jobs().take<Made>(k, bytes)) {
      const size = asked.get(m.key) ?? 0;
      if (this.residents.take(m.key, m.made, size)) continue;
      this.noRoom.add(m.key, size, m.made.words.length + m.made.index.length);
      if (!told.has(m.key)) {
        told.add(m.key);
        console.error(`No room for ${m.key.slice(0, 80)}; it stays at a coarser level while it is small.`);
      }
    }
  }

  prepare(s: Seen): void {
    const { kind, item: { data } } = s.entry;
    if (!kind.detailScale) return;
    const size = sizeOf(s), last = kind.levels.length - 1;
    let ready = true;
    for (const [l, level] of kind.levels.entries()) for (const mesh of [level, ...level.more ?? []]) {
      const job = mesh.needs?.job;
      if (!job) continue;
      const name = this.nameOf(kind, job, data);
      const measured = this.residents.error(name);
      if (!measured) this.schedule(kind, data, job, size, l === last ? 1 + size : size / (1 + size) / l);
      if (l === last && !this.residents.has(name)) ready = false;
    }
    const old = this.residents.previous(s.entry);
    if (old && old !== s.entry && !ready) {
      const nearest = kind.levels[last]!;
      for (const mesh of [nearest, ...nearest.more ?? []]) {
        const job = mesh.needs?.job;
        if (job) this.schedule(kind, data, job, size, 1 + size);
      }
      s.entry = old;
      s.distM = Math.max(0, s.originM - old.reachM);
    }
  }

  private level(s: Seen, meshes: readonly number[], off: LevelChoice, first: number, min = 0, region?: number, entry = s.entry) {
    const { kind, item: { data } } = s.entry, size = sizeOf(s);
    const missing = new Map<number, LevelMesh[]>(), scale = kind.detailScale?.(data);
    const prior = scale !== undefined && off.pxPerM ? previous(entry, first) : -1;
    const errorAt = (i: number) => {
      const level = kind.levels[i]!;
      if (scale === undefined) return level.error(data);
      if (i < min) return { lengthM: Infinity, light: Infinity };
      let lengthM = 0, active = false;
      for (const mesh of meshes) {
        const use = meshOf(level, mesh), job = use.needs?.job;
        if (!job) {
          if (use.omitted) {
            const e = this.residents.error(this.nameOf(kind, use.omitted, data));
            lengthM = Math.max(lengthM, scale * (e?.omittedM ?? Infinity));
          }
          if (use.corners) return i === 0 ? { lengthM: 2 * s.entry.reachM, light: 0 } : level.error(data);
          continue;
        }
        active = true;
        const name = this.nameOf(kind, job, data);
        const error = region === undefined ? this.residents.error(name) : this.residents.regions(name)?.[region]?.error;
        if (!error) return { lengthM: Infinity, light: Infinity };
        const distanceM = scale * measuredM(error, kind.distributed);
        if (use.measuresWhole) return { lengthM: distanceM, light: 0 };
        lengthM = Math.max(lengthM, distanceM);
      }
      return { lengthM: active ? lengthM : Infinity, light: 0 };
    };
    const ready = (l: number) => {
      const absent = meshes.map(m => meshOf(kind.levels[l]!, m)).filter(({ needs: n }) =>
        n?.job && !this.residents.has(this.nameOf(kind, n.job, data)) || n?.build && !this.builds.ready(jobKey(kind, n.build, data)));
      if (absent.length) missing.set(l, absent);
      return !absent.length;
    };
    const choice = choose(kind, data, off, ready, errorAt, prior);
    const want = choice.want;
    let draw = choice.draw;
    if (scale !== undefined && draw < want) {
      for (let l = want + 1; l < kind.levels.length; l++) if (ready(l)) { draw = l; break; }
    }
    const { lengthM } = errorAt(draw), px = lengthM / off.lengthM;
    for (const [l, list] of missing) for (const { needs: n } of list) {
      if (scale !== undefined && l !== want) continue;
      const priority = l === want ? px : px / 2;
      if (n!.job && !this.schedule(kind, data, n!.job, size, priority)) continue;
      if (n!.build) { this.waiting++; this.builds.ask(kind, n!.build, data, priority); }
    }
    const held = prior === draw && draw > min && errorAt(draw - 1).lengthM < off.lengthM;
    const why: Decision['why'] = draw !== want ? 'waiting' : held ? 'hysteresis'
      : off.pxPerM && lengthM * off.pxPerM > 1 ? 'budget' : draw === kind.levels.length - 1 ? 'near' : 'distance';
    let nextPx = Infinity;
    if (off.pxPerM && scale !== undefined) for (let i = min; i < draw; i++) {
      const cost = errorAt(i).lengthM * off.pxPerM * (i < prior ? DETAIL_STEP : 1);
      if (cost >= off.lengthM * off.pxPerM) nextPx = Math.min(nextPx, cost);
    }
    return { draw, why, off, lengthM, nextPx };
  }

  /** Asks for work that nothing in this picture waits for (ahead.ts): behind all that is seen. */
  early(kind: AnyKind, data: unknown, job: string): void {
    const name = this.nameOf(kind, job, data);
    if (!this.noRoom.has(name, 0) && !this.residents.has(name) && !this.jobs().hopeless(name)) this.jobs().ask(kind, job, this.inputOf(kind, job, data), 0.5);
  }
  /** The draws of a thing. `off`: how far a part at this distance may be off. `box`: where a part is on the screen; null: nowhere. */
  of(s: Seen, resident: Resident, off: (distM: number) => LevelChoice, box: (p: Seen) => Box | null): Draw[] {
    const { kind, item: { data, groups } } = s.entry, meshes = [...new Set(groups?.map(g => g.mesh ?? 0) ?? [0])], out: Draw[] = [];
    // The far levels are chosen for the thing as one, all meshes together, so that one form takes the place of another at once.
    const far = this.level(s, meshes, off(Math.max(s.distM, NEAR_M)), -1);
    const whole = !!kind.levels[far.draw]!.whole, near = kind.levels.findIndex(l => !l.whole);
    const main = kind.levels[far.draw]!.needs?.job;
    const regions = !groups && !whole && main ? this.residents.regions(this.nameOf(kind, main, data)) : undefined;
    for (const p of parts(s, whole, regions)) {
      const own = whole || !groups && !regions ? far : this.level(p, [p.mesh], off(Math.max(p.distM, NEAR_M)),
        p.region ?? p.first, regions ? 1 : near, p.region, s.entry);
      const choice = own.draw < (regions ? 1 : near) ? far : own;
      const level = choice.draw, use = meshOf(kind.levels[level]!, p.mesh), last = out[out.length - 1], b = box(p);
      if (!use.needs?.job && !use.corners) continue;   // this mesh has no part in this level
      // Neighbours of one level go in one draw, as long as it stays well under a submission.
      if (!regions && last?.level === level && last.mesh === p.mesh && last.first + last.count === p.first && !!last.box === !!b && cornersOf(last) / last.count * (last.count + p.count) < PART_CORNERS / 4) { last.count += p.count;
        last.nextPx = Math.min(last.nextPx!, choice.nextPx);
        if (last.decision) {
          last.decision.triangles = cornersOf(last) / 3;
          last.decision.errorPx = Math.max(last.decision.errorPx, choice.lengthM * (choice.off.pxPerM ?? 1 / choice.off.lengthM));
        }
        if (b) last.box = around(last.box!, b); continue; }
      const draw: Draw = { seen: s, resident, made: use.needs?.job ? this.residents.use(this.nameOf(kind, use.needs.job, data), sizeOf(p)) : null, level, mesh: p.mesh, corners: use.corners ?? 0, box: b, first: p.first, count: p.count };
      if (p.region !== undefined && draw.made) {
        const range = draw.made.regions![p.region]!;
        draw.region = p.region;
        draw.made = { ...draw.made, indexAt: draw.made.indexAt + range.first, index: range.count, error: range.error };
      }
      draw.nextPx = Math.min(choice.nextPx, far.nextPx);
      draw.decision = decision(draw, choice.off, choice.why, choice.lengthM, cornersOf(draw));
      out.push(draw);
    }
    return out;
  }
}
/** As many as the corners of one picture allow, in their order. One draw may never have more than a submission's worth. */
export function within(list: readonly Draw[], cut: () => void, focalPx?: number, previous?: Set<string>): Draw[] {
  const entries: { first: number; end: number; total: number; largestPart: number; kept: boolean }[] = [];
  let requested = 0;
  for (let first = 0; first < list.length;) {
    const draw = list[first]!;
    let end = first + 1;
    if (draw.region !== undefined) {
      while (end < list.length && list[end]!.seen === draw.seen && list[end]!.region !== undefined) end++;
    }
    let total = 0, largestPart = 0;
    for (let i = first; i < end; i++) {
      const corners = cornersOf(list[i]!);
      total += corners;
      largestPart = Math.max(largestPart, corners);
    }
    entries.push({ first, end, total, largestPart, kept: false });
    requested += total;
    first = end;
  }
  const key = (x: Draw) => x.region === undefined ? x.seen.entry.key + '/' + x.mesh + '/' + x.first : x.seen.entry.key;
  let order = entries;
  if (focalPx && requested > MOST_CORNERS) {
    const sizes = entries.map(entry => {
      const draw = list[entry.first]!, s = draw.seen;
      return { entry, key: key(draw), radiusPx: s.entry.reachM * focalPx / s.originM };
    });
    order = largest(sizes, sizes.length, previous).map(x => x.entry);
  }
  previous?.clear();
  let remaining = MOST_CORNERS;
  for (const entry of order) {
    if (entry.largestPart > PART_CORNERS || entry.total > remaining) continue;
    remaining -= entry.total;
    entry.kept = true;
    previous?.add(key(list[entry.first]!));
  }
  const accepted: Draw[] = [];
  for (const { first, end, kept } of entries) for (let i = first; i < end; i++) {
    if (kept) accepted.push(list[i]!);
    else cut();
  }
  return accepted;
}
/** Error allowed goes up in such steps when a picture has too many corners, and down again by one a picture when there is room for the finer one. */
const STEP = DETAIL_STEP, COARSEST = 8, ROOM = 0.6;
/**
 * How far off the parts of a picture may be, in shares of what is asked. A full wood at the finest levels has more corners than a picture may have: then all of it gets
 * somewhat coarser, near and far alike, in place of its far half being left out.
 */
export class Detail {
  allowed = 1;
  used = 1;
  /** The draws at the finest detail that fits. */
  of(draws: (allowed: number) => Draw[], most = MOST_CORNERS, aim = most): Draw[] {
    const sum = (l: readonly Draw[]) => l.reduce((n, x) => n + cornersOf(x), 0);
    let list = draws(this.allowed), n = sum(list);
    while (n > most || this.allowed < COARSEST && n > aim) {
      const next = list.reduce((min, d) => Math.min(min, d.nextPx ?? Infinity), Infinity);
      if (this.allowed >= COARSEST && !Number.isFinite(next)) break;
      const step = this.allowed * STEP;
      this.allowed = this.allowed < COARSEST ? Math.min(COARSEST, step) : Math.max(step, next * (1 + Number.EPSILON));
      n = sum(list = draws(this.allowed));
    }
    this.used = this.allowed;
    this.allowed = Math.min(COARSEST, n < ROOM * aim ? Math.max(1, this.allowed / STEP) : this.allowed);
    return list;
  }
}
