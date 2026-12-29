import { largest } from '../visible';
/**
 * From things to draws: which runs of a thing's pieces go with which mesh, at which level, for the eye and for the sun view. What a better level needs is asked for here.
 */
import type { Builds } from '../builds';
import { choose, type LevelChoice } from '../choose';
import type { Seen } from '../items';
import { jobKey, type Jobs } from '../jobs';
import type { AnyKind, Level, LevelMesh } from '../kind';
import type { V3 } from '../../core/matter-types';
import { around, type Box } from './frame';
import type { MadeAt, Resident, Residents } from './residents';

/** Nearest distance drawn, m. Reversed depth in 32 bits keeps its precision however far. */
export const NEAR_M = 0.02;
/** Corners in one submission, and in one picture for each of the two passes that draw them: nearer things first, the rest is left out and counted. */
export const PART_CORNERS = 2e6, MOST_CORNERS = 2.4e7;

/** A run of pieces of one thing in one mesh at one level. `mesh`: 0 the level's own, then those of its `more`. */
export interface Draw { seen: Seen; resident: Resident; made: MadeAt | null; level: number; mesh: number; corners: number; box: Box | null; first: number; count: number }
/** A thing, or a run of its pieces, as if it were one. */
interface Part extends Seen { first: number; count: number; mesh: number }

export const cornersOf = (x: Draw): number => each(x) * x.count;
/** Corners of one piece. */
export const each = (x: Pick<Draw, 'made' | 'corners'>): number => x.made ? x.made.corners || (x.corners ? Math.min(x.corners, x.made.index) : x.made.index) : x.corners;
/** What the shader is told of a draw apart from its pieces: draws alike in this share one entry. */
export const levelKey = (x: Draw): string => `${x.level} ${x.mesh} ${x.made?.wordsAt ?? 0}`;
const meshOf = (l: Level<any>, mesh: number): LevelMesh => mesh ? l.more![mesh - 1]! : l;

/** Its groups, each with its own place and size; for a thing that is decided as a whole, one part for each run of a mesh. */
export function parts(s: Seen, whole: boolean): Part[] {
  const { item } = s.entry, out: Part[] = [], size = item.size ?? 1;
  if (!item.groups) return [{ ...s, first: 0, count: item.pieces?.length ?? 1, mesh: 0 }];
  let first = 0;
  const range = s.entry.kind.rangeM?.(item.data);
  for (const g of item.groups) {
    const mesh = g.mesh ?? 0, last = out[out.length - 1];
    if (whole && last?.mesh === mesh) last.count += g.count;
    else if (whole) out.push({ ...s, first, count: g.count, mesh });
    else {
      const at = s.at.map((x, i) => x + size * (s.axes[0][i]! * g.at[0] + s.axes[1][i]! * g.at[1] + s.axes[2][i]! * g.at[2])) as unknown as V3, originM = Math.hypot(...at), reachM = g.reachM * size;
      if (!range || originM + reachM > range[0] && originM - reachM < range[1]) out.push({ ...s, entry: { ...s.entry, reachM }, at, originM, distM: Math.max(range?.[0] ?? 0, originM - reachM), first, count: g.count, mesh });
    }
    first += g.count;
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

  /** The level to draw now, of those whose `meshes` are there. A better one is asked for, by how far off this one is. */
  private level(kind: AnyKind, data: unknown, meshes: readonly number[], off: LevelChoice, size: number): number {
    const missing = new Map<number, LevelMesh[]>();
    const lacks = (l: number) => meshes.map(m => meshOf(kind.levels[l]!, m)).filter(({ needs: n }) => n?.job && !this.residents.has(this.nameOf(kind, n.job, data)) || n?.build && !this.builds.ready(jobKey(kind, n.build, data)));
    const { want, draw } = choose(kind, data, off, l => { const m = lacks(l); if (m.length) missing.set(l, m); return !m.length; });
    // In errors allowed, which is pixels for the eye.
    const px = kind.levels[draw]!.error(data).lengthM / off.lengthM;
    for (const [l, list] of missing) for (const { needs: n } of list) {
      const first = l === want ? px : px / 2, name = n!.job ? this.nameOf(kind, n!.job, data) : '';
      if (name && (this.noRoom.has(name, size) || this.jobs().hopeless(name))) continue;
      this.waiting++;
      if (name) this.asked.set(name, Math.max(size, this.asked.get(name) ?? 0));
      if (name && !this.residents.has(name)) this.jobs().ask(kind, n!.job!, this.inputOf(kind, n!.job!, data), first); else this.builds.ask(kind, n!.build!, data, first);
    }
    return draw;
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
    const far = this.level(kind, data, meshes, off(Math.max(s.distM, NEAR_M)), sizeOf(s)), whole = far === 0 || !!kind.levels[far]!.whole, near = kind.levels.findIndex(l => !l.whole);
    for (const p of parts(s, whole)) {
      const own = whole ? far : this.level(kind, data, [p.mesh], off(Math.max(p.distM, NEAR_M)), sizeOf(p));
      // A far part of a near thing may want a form that stands for the whole, or may have to wait: it is drawn as its nearest part could be.
      const level = own < near ? far : own, use = meshOf(kind.levels[level]!, p.mesh), last = out[out.length - 1], b = box(p);
      if (!use.needs?.job && !use.corners) continue;   // this mesh has no part in this level
      // Neighbours of one level go in one draw, as long as it stays well under a submission.
      if (last?.level === level && last.mesh === p.mesh && last.first + last.count === p.first && !!last.box === !!b && cornersOf(last) / last.count * (last.count + p.count) < PART_CORNERS / 4) { last.count += p.count; if (b) last.box = around(last.box!, b); continue; }
      out.push({ seen: s, resident, made: use.needs?.job ? this.residents.use(this.nameOf(kind, use.needs.job, data), sizeOf(p)) : null, level, mesh: p.mesh, corners: use.corners ?? 0, box: b, first: p.first, count: p.count });
    }
    return out;
  }
}
/** As many as the corners of one picture allow, in their order. One draw may never have more than a submission's worth. */
export function within(list: readonly Draw[], cut: () => void, focalPx?: number, previous?: Set<string>): Draw[] {
  let sum = 0;
  const key = (x: Draw) => x.seen.entry.key + '/' + x.mesh + '/' + x.first;
  let order = list;
  if (focalPx && list.reduce((total, x) => total + cornersOf(x), 0) > MOST_CORNERS) {
    const sizes = list.map(x => ({ x, key: key(x), radiusPx: x.seen.entry.reachM * focalPx / x.seen.originM }));
    order = largest(sizes, sizes.length, previous).map(v => v.x);
  }
  previous?.clear();
  const kept = order.filter(x => {
    const n = cornersOf(x);
    if (n > PART_CORNERS || sum + n > MOST_CORNERS) { cut(); return false; }
    sum += n;
    previous?.add(key(x));
    return true;
  });
  if (list === order) return kept;
  const members = new Set(kept);
  return list.filter(x => members.has(x));
}
/** Error allowed goes up in such steps when a picture has too many corners, and down again by one a picture when there is room for the finer one. */
const STEP = 1.19, COARSEST = 8, ROOM = 0.6;
/**
 * How far off the parts of a picture may be, in shares of what is asked. A full wood at the finest levels has more corners than a picture may have: then all of it gets
 * somewhat coarser, near and far alike, in place of its far half being left out.
 */
export class Detail {
  allowed = 1;
  declare used?: number;
  /** The draws at the finest detail that fits. */
  of(draws: (allowed: number) => Draw[], most = MOST_CORNERS): Draw[] {
    const sum = (l: readonly Draw[]) => l.reduce((n, x) => n + cornersOf(x), 0);
    let list = draws(this.allowed), n = sum(list);
    while (n > most && this.allowed < COARSEST) { this.allowed = Math.min(COARSEST, this.allowed * STEP); n = sum(list = draws(this.allowed)); }
    this.used = this.allowed;
    if (n < ROOM * most) this.allowed = Math.max(1, this.allowed / STEP);
    return list;
  }
}
