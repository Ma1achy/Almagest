import { onceIfLarge } from '../../picture/stored-table';
import { BoundedMap } from '../../../../core/memory/cache';
import { attemptAsync } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import type { Answer, AnswerFault, UniverseAsked } from '../../../../universe/address/faces';
import { written, YEAR_STEPS, type Moment } from '../../../../universe/time/clock';
import { existingWork, hasWorkers, work } from '../../../run/jobs/index';
import type { Jobs } from '../../../run/jobs/queue';
import { cameraIn } from '../../camera/flight/view-axes';
import type { FlatScene } from '../../debug-picture/scene';
import type { GalaxyMatter } from '../galaxies/matter';
import { GalaxyCells, type NebulaSpheres } from '../galaxies/cells';
import type { GalaxyPart } from '../galaxies/part-colour';
import type { Eye } from '../../level/world';
import type { StarHome } from '../../star-life/level';
import type { UnitInterval } from '../../../../core/units';
import { Arrival } from '../../../run/level/gives-way';
import { pictureErrorPx } from '../../../run/level/picture-error';
import type { Passing } from '../../../run/level/passing';
import { TreeOnChip } from '../tree/chip';
import { galaxyRoots } from '../tree/content';
import type { VtTree } from '../tree';
import { ownShare } from './opening';
import { starSideOf } from '../galaxies/matter';
import { FIRST_SIDE, interstellarJobs, type GalaxyMatterAsk, type GalaxyMatterResult, type OlderStarsResult } from './jobs';

export type MatterQueue = Pick<Jobs, 'request' | 'peek'> & Partial<Pick<Jobs, 'kept' | 'hands'>>;

interface Kept {
  readonly opened: number;
  readonly revision: number;
  readonly moment: Moment;
  parts: readonly GalaxyMatter[];
  fresh: boolean;
  radiusPx: number;
  share: UnitInterval;
  hidden?: boolean;
  roots?: ReturnType<typeof galaxyRoots>;
  asked?: { readonly side: number; readonly stop: AbortController };
  fault?: AnswerFault;
  older?: readonly GalaxyMatter[];
  arrival: Arrival;
  readonly opening: Arrival;
  lights?: true;
  seenIn?: number;
}

// source: OURS, more than the galaxies whose matter a view shows at once: with fewer each would throw out the next in every frame, and all be made for ever
export const GALAXIES_KEPT = 64;
// source: a galaxy's gas and stars turn over in some hundred million years, far longer than this.
const LASTS: Moment = 1_000_000n * YEAR_STEPS;
// source: OURS, three cells of the map of stars a pixel at every step; the last, 62 MB, is for a galaxy that fills the picture
const SIDES = [128, 256, 512, 1024] as const;

// source: one thread in Node, the older stars take 2 s of a map of 512 a side and 8 of one of 1024, and every further hand some 2.6 s to open the galaxy
const BANDS = 4, BANDED_SIDE = 1024;

const sideFor = (radiusPx: number) => SIDES.find(side => 2 * radiusPx < 0.6 * side) ?? SIDES.at(-1)!;
// source: OURS, a coarser map is taken once the galaxy is so much smaller than the largest that map is for, so that an eye which stays there does not have both made in turn
const STEPS_BACK = .75;

// source: OURS, an address may hold another galaxy after an edit or by another design, so that rows are named by the opening they were made for
let openings = 0;

export class GalaxyMatters {
  private readonly kept = new BoundedMap<string, Kept>(GALAXIES_KEPT);
  private readonly trees = new WeakMap<GalaxyMatter, { tree: VtTree; cells: GalaxyCells; chip: TreeOnChip }>();
  // source: OURS, each answer to the page carries the stars of both maps while one passes into the other. Every map of one opening has the same stars, so they go out once
  private readonly mixtures = new WeakMap<GalaxyMatter, GalaxyMatter['mixture']>();
  private seen = new Set<string>();
  private picture = 0;

  constructor(
    private readonly universe: UniverseAsked,
    private readonly wake: () => void,
    private readonly revisionOf: (address: string) => number,
    private readonly jobs?: MatterQueue,
  ) {}

  get late(): string[] {
    const late = [...this.kept].filter(([address, kept]) => (kept.asked && kept.asked.side >= (kept.parts[0]?.side ?? 0) || this.opens(kept)) && this.seen.has(address)).map(([address]) => address);
    this.seen = new Set();
    return late;
  }

  // source: an arrival at the Moon on the chip (2 January 2027), 11 s of matter for nine galaxies of the view that was left went on beside the land of the world. What was asked for ahead of any view stays
  begin(): void {
    for (const kept of this.kept.values()) if (kept.asked && kept.seenIn !== undefined && kept.seenIn < this.picture) { kept.asked.stop.abort(); kept.asked = undefined; }
    this.picture++;
  }

  get held() { return this.kept; }

  private get queue(): MatterQueue | undefined { return this.jobs ?? (hasWorkers() ? existingWork() ?? work() : undefined); }

  private opens({ parts, opening, lights }: Kept) { return !!lights && parts.length > 0 && opening.shown < 1; }

  ownShare(address: string, radiusPx: number, passing: Passing | undefined): UnitInterval {
    const kept = this.kept.peek(address);
    if (kept?.fault || !this.queue) return 1;
    // source: OURS, a galaxy whose light is refused never opens, and no picture waits for it
    if (kept) kept.lights = true;
    return kept ? ownShare(radiusPx, kept.opening.step(kept.parts.length > 0, passing)) : 0;
  }

  // source: OURS, how far the map that came last has taken the place of the one before it
  shownOf(address: string, passing: Passing | undefined): UnitInterval {
    const kept = this.kept.peek(address);
    if (!kept?.older) return 1;
    const shown = kept.arrival.step(true, passing);
    if (shown === 1) kept.older = undefined;
    return shown;
  }

  hides(address: string, hidden: boolean): void {
    const kept = this.kept.peek(address);
    if (!kept) return;
    kept.hidden = hidden;
    if (hidden && kept.parts.length && kept.asked) { kept.asked.stop.abort(); kept.asked = undefined; }
  }

  letGo(address: string): void {
    this.kept.peek(address)?.asked?.stop.abort();
    this.kept.delete(address);
  }

  clear(): void {
    for (const kept of this.kept.values()) kept.asked?.stop.abort();
    this.kept.clear();
  }

  private ask(address: string, kept: Kept, side: number, first: boolean): void {
    const { queue } = this;
    if (!queue) return;
    const stop = new AbortController();
    kept.asked = { side, stop };
    const { seed, how } = this.universe;
    const wish: GalaxyMatterAsk = { seed, how, address, ticks: written(kept.moment), revision: kept.revision, side };
    heard(attemptAsync(
      () => this.make(queue, wish, first ? 'frame' : 'finer', stop.signal, () => pictureErrorPx(first ? kept.radiusPx : 2 * kept.radiusPx / kept.parts[0]!.side, kept.share)),
      (why): AnswerFault => ({ kind: 'not-loaded', face: 'galaxy', why: String(why) }),
    ).then(made => {
      if (stop.signal.aborted) return;
      kept.asked = undefined;
      const result: Answer<readonly GalaxyMatter[]> = made.ok ? made.value.result : made;
      if (result.ok) {
        // source: OURS, a map that comes while another passes in takes the place of the one that is seen the less
        if (kept.parts.length && !(kept.older && kept.arrival.shown < 0.5)) { kept.older = kept.parts; kept.arrival = new Arrival(0); }
        if (kept.fresh) for (const [i, part] of result.value.entries()) if (kept.parts[i]) this.mixtures.set(part, this.mixtureOf(kept.parts[i]));
        kept.parts = result.value; kept.roots = undefined; kept.fresh = true;
      }
      else kept.fault = result.error;
      this.wake();
    }), 'Matter of the galaxy at ' + address);
  }

  private mixtureOf(matter: GalaxyMatter) { return this.mixtures.get(matter) ?? matter.mixture; }

  private async make(queue: MatterQueue, wish: GalaxyMatterAsk, reason: 'frame' | 'finer', signal: AbortSignal, errorPx: () => number): Promise<GalaxyMatterResult> {
    const whole = (older?: GalaxyMatterAsk['older']) => queue.request<GalaxyMatterResult>(interstellarJobs, 'matter', { ...wish, older }, reason, signal, errorPx);
    if (wish.side < BANDED_SIDE || (queue.hands ?? 1) <= 1) return whole();
    const kept = await queue.kept?.<GalaxyMatterResult>(interstellarJobs, 'matter', wish);
    if (kept) return kept;
    const rows = starSideOf(wish.side) / BANDS;
    const bands = await Promise.all(Array.from({ length: BANDS }, (_, i) => queue.request<OlderStarsResult>(
      interstellarJobs, 'older-stars', { ...wish, from: i * rows, to: (i + 1) * rows }, reason, signal, errorPx)));
    const older: (readonly Float32Array[])[] = [];
    for (const { result } of bands) {
      if (!result.ok) return { result };
      older.push(result.value);
    }
    return whole(older);
  }

  prepare(address: string, moment: Moment, radiusPx?: number, share: UnitInterval = 1) {
    const revision = this.revisionOf(address);
    if (radiusPx !== undefined) this.seen.add(address);
    let kept = this.kept.get(address);
    if (!kept || kept.revision !== revision || moment - kept.moment > LASTS || kept.moment - moment > LASTS) {
      kept?.asked?.stop.abort();
      kept = { opened: ++openings, revision, moment, radiusPx: 0, share, parts: kept?.parts ?? [], fresh: false, older: kept?.older, arrival: kept?.arrival ?? new Arrival(0), opening: kept?.opening ?? new Arrival(0) };
      this.kept.set(address, kept);
    }
    if (radiusPx !== undefined) { kept.radiusPx = radiusPx; kept.share = share; kept.seenIn = this.picture; }
    if (!kept.fault && !kept.asked && !kept.parts.length) this.ask(address, kept, FIRST_SIDE, true);
    return kept;
  }

  olderOf(home: StarHome, out: FlatScene): GalaxyPart[] | undefined {
    const kept = this.kept.peek(home.address);
    return kept?.older && this.drawn(home, kept, kept.older, out);
  }

  partsOf(home: StarHome, eye: Eye, out: FlatScene, tell: (fault: AnswerFault) => void, nebulae?: NebulaSpheres): GalaxyPart[] {
    const { address, galaxy } = home, full = galaxy.stars?.tree;
    const kept = this.prepare(address, eye.time);
    const { radiusPx } = kept, has = kept.parts[0], finer = sideFor(radiusPx), wanted = has ? Math.max(finer, Math.min(has.side, sideFor(radiusPx / STEPS_BACK))) : finer;
    if (kept.fault) tell(kept.fault);
    else if (!kept.asked && !kept.hidden && has && (!kept.fresh || has.side !== wanted)) this.ask(address, kept, wanted, false);
    if (!kept.parts.length) return [];
    if (full) {
      kept.roots = undefined;
      full.select(cameraIn(home.camera, eye.frames, galaxy.frame), 2 / eye.focalPx);
    } else if (!kept.roots || kept.roots.ok && kept.roots.value.frames[0]?.parent !== galaxy.frame) {
      kept.roots = galaxyRoots(galaxy.frame, kept.parts);
    }
    if (kept.roots && !kept.roots.ok) {
      tell({ kind: 'outside-law', law: 'galaxy bounds', says: kept.roots.error.message });
      return [];
    }
    return this.drawn(home, kept, kept.parts, out, tell, nebulae);
  }

  private drawn({ address, galaxy, distanceM, radiusM }: StarHome, { revision, radiusPx, opened, roots }: Kept, parts: readonly GalaxyMatter[], out: FlatScene, tell?: (fault: AnswerFault) => void, nebulae?: NebulaSpheres): GalaxyPart[] {
    const full = galaxy.stars?.tree, flat = full ?? (roots?.ok ? roots.value : undefined);
    if (!flat) return [];
    return parts.slice(0, flat.frames.length).map((matter, system) => {
      const own = `${address}/${system}/${revision}.${opened}`, name = `${own}/${matter.side}`;
      let held = this.trees.get(matter);
      if (held?.tree !== flat.tree) {
        const cells = new GalaxyCells(matter.peaks);
        this.trees.set(matter, held = { tree: flat.tree, cells, chip: new TreeOnChip(flat.tree, system, cells, name + (full ? '/tree' : '/roots')) });
      }
      if (system === 0) held!.cells.hold(nebulae);
      held!.chip.sync();
      if (held!.chip.lost) tell?.({ kind: 'outside-law', law: 'clouds in one cell of a galaxy', says: `${held!.chip.lost} clouds or nebulae found no place in the lists of ${name}` });
      const frame = flat.frames[system]!;
      const { chip } = held!;
      return { galaxy: own, side: matter.side, radiusPx, matter: out.volumes.hold({ key: name, revision: 0, data: matter.rows, ...onceIfLarge(matter.rows) }), tree: out.volumes.hold(chip), treeRoom: chip.room,
        radius: matter.radius, mixture: this.mixtureOf(matter), frame: out.space(frame), unitPc: frame.unitPc, lum: matter.lum, ...system === 0 && { near: galaxy.stars?.near.kept },
        ...matter.knots && distanceM > radiusM && { knots: matter.knots } };
    });
  }
}
