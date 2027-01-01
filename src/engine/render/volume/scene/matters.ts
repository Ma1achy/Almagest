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
import { TreeOnChip } from '../tree/chip';
import { galaxyRoots } from '../tree/content';
import type { VtTree } from '../tree';
import { starSideOf } from '../galaxies/matter';
import { interstellarJobs, type GalaxyMatterAsk, type GalaxyMatterResult, type OlderStarsResult } from './jobs';

export type MatterQueue = Pick<Jobs, 'request' | 'peek'> & Partial<Pick<Jobs, 'kept' | 'hands'>>;

interface Kept {
  readonly opened: number;
  readonly revision: number;
  readonly moment: Moment;
  parts: readonly GalaxyMatter[];
  fresh: boolean;
  radiusPx: number;
  roots?: ReturnType<typeof galaxyRoots>;
  asked?: { readonly side: number; readonly stop: AbortController };
  fault?: AnswerFault;
}

// source: OURS, more than the galaxies whose matter a view shows at once: with fewer each would throw out the next in every frame, and all be made for ever
export const GALAXIES_KEPT = 64;
// source: a galaxy's gas and stars turn over in some hundred million years, far longer than this.
const LASTS: Moment = 1_000_000n * YEAR_STEPS;
const FIRST_SIDE = 64;
// source: OURS, three cells of the map of stars a pixel at every step; the last, 62 MB, is for a galaxy that fills the picture
const SIDES = [128, 256, 512, 1024] as const;

// source: one thread in Node, the older stars take 2 s of a map of 512 a side and 8 of one of 1024, and every further hand some 2.6 s to open the galaxy
const BANDS = 4, BANDED_SIDE = 1024;

const sideFor = (radiusPx: number) => SIDES.find(side => 2 * radiusPx < 0.6 * side) ?? SIDES.at(-1)!;

// source: OURS, an address may hold another galaxy after an edit or by another design, so that rows are named by the opening they were made for
let openings = 0;

export class GalaxyMatters {
  private readonly kept = new BoundedMap<string, Kept>(GALAXIES_KEPT);
  private readonly trees = new WeakMap<GalaxyMatter, { tree: VtTree; cells: GalaxyCells; chip: TreeOnChip }>();
  private seen = new Set<string>();

  constructor(
    private readonly universe: UniverseAsked,
    private readonly wake: () => void,
    private readonly revisionOf: (address: string) => number,
    private readonly jobs?: MatterQueue,
  ) {}

  get late(): string[] {
    const late = [...this.kept].filter(([address, kept]) => kept.asked && this.seen.has(address)).map(([address]) => address);
    this.seen = new Set();
    return late;
  }

  get held() { return this.kept; }

  clear(): void {
    for (const kept of this.kept.values()) kept.asked?.stop.abort();
    this.kept.clear();
  }

  private ask(address: string, kept: Kept, side: number, first: boolean): void {
    const queue = this.jobs ?? (hasWorkers() ? existingWork() ?? work() : undefined);
    if (!queue) return;
    const stop = new AbortController();
    kept.asked = { side, stop };
    const { seed, how } = this.universe;
    const wish: GalaxyMatterAsk = { seed, how, address, ticks: written(kept.moment), revision: kept.revision, side };
    heard(attemptAsync(
      () => this.make(queue, wish, first ? 'frame' : 'screen', stop.signal, () => first ? kept.radiusPx : 2 * kept.radiusPx / kept.parts[0]!.side),
      (why): AnswerFault => ({ kind: 'not-loaded', face: 'galaxy', why: String(why) }),
    ).then(made => {
      if (stop.signal.aborted) return;
      kept.asked = undefined;
      const result: Answer<readonly GalaxyMatter[]> = made.ok ? made.value.result : made;
      if (result.ok) { kept.parts = result.value; kept.roots = undefined; kept.fresh = true; }
      else kept.fault = result.error;
      this.wake();
    }), 'Matter of the galaxy at ' + address);
  }

  private async make(queue: MatterQueue, wish: GalaxyMatterAsk, reason: 'frame' | 'screen', signal: AbortSignal, errorPx: () => number): Promise<GalaxyMatterResult> {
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

  prepare(address: string, moment: Moment, radiusPx?: number) {
    const revision = this.revisionOf(address);
    if (radiusPx !== undefined) this.seen.add(address);
    let kept = this.kept.get(address);
    if (!kept || kept.revision !== revision || moment - kept.moment > LASTS || kept.moment - moment > LASTS) {
      kept?.asked?.stop.abort();
      kept = { opened: ++openings, revision, moment, radiusPx: 0, parts: kept?.parts ?? [], fresh: false };
      this.kept.set(address, kept);
    }
    if (radiusPx !== undefined) kept.radiusPx = radiusPx;
    if (!kept.fault && !kept.asked && !kept.parts.length) this.ask(address, kept, FIRST_SIDE, true);
    return kept;
  }

  partsOf(home: StarHome, eye: Eye, out: FlatScene, tell: (fault: AnswerFault) => void, nebulae?: NebulaSpheres): GalaxyPart[] {
    const { address, galaxy } = home, full = galaxy.stars?.tree;
    const kept = this.prepare(address, eye.time);
    const { revision, radiusPx } = kept, wanted = sideFor(radiusPx), has = kept.parts[0];
    if (kept.fault) tell(kept.fault);
    else if (!kept.asked && has && (!kept.fresh || has.side < wanted)) this.ask(address, kept, wanted, false);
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
    const flat = full ?? kept.roots!.value;
    return kept.parts.slice(0, flat.frames.length).map((matter, system) => {
      const own = `${address}/${system}/${revision}.${kept.opened}`, name = `${own}/${matter.side}`;
      let held = this.trees.get(matter);
      if (held?.tree !== flat.tree) {
        const cells = new GalaxyCells(matter.peaks);
        this.trees.set(matter, held = { tree: flat.tree, cells, chip: new TreeOnChip(flat.tree, system, cells, name + (full ? '/tree' : '/roots')) });
      }
      if (system === 0) held!.cells.hold(nebulae);
      held!.chip.sync();
      if (held!.chip.lost) tell({ kind: 'outside-law', law: 'clouds in one cell of a galaxy', says: `${held!.chip.lost} clouds or nebulae found no place in the lists of ${name}` });
      const frame = flat.frames[system]!;
      const { chip } = held!;
      return { galaxy: own, side: matter.side, radiusPx, matter: out.volumes.hold({ key: name, revision: 0, data: matter.rows }), tree: out.volumes.hold(chip), treeRoom: chip.room,
        radius: matter.radius, mixture: matter.mixture, frame: out.space(frame), unitPc: frame.unitPc, lum: matter.lum, ...system === 0 && { near: galaxy.stars?.near.kept },
        ...matter.knots && home.distanceM > home.radiusM && { knots: matter.knots } };
    });
  }
}
