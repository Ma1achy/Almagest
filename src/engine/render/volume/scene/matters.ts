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
import type { VtTree } from '../tree';
import { interstellarJobs, type GalaxyMatterAsk, type GalaxyMatterResult } from './jobs';

export type MatterQueue = Pick<Jobs, 'request' | 'peek'>;

interface Kept {
  readonly revision: number;
  readonly moment: Moment;
  parts: readonly GalaxyMatter[];
  fresh: boolean;
  asked?: { readonly side: number; readonly stop: AbortController };
  fault?: AnswerFault;
}

const MOST_KEPT = 64;
// source: a galaxy's gas and stars turn over in some hundred million years, far longer than this.
const LASTS: Moment = 1_000_000n * YEAR_STEPS;
const FIRST_SIDE = 64;
const SIDES = [128, 256, 512] as const;
const SHADOWED_SIDE = 256;

const sideFor = (radiusPx: number) => SIDES.find(side => 2 * radiusPx < 0.6 * side) ?? SIDES.at(-1)!;

export class GalaxyMatters {
  private readonly kept = new BoundedMap<string, Kept>(MOST_KEPT);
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

  private ask(address: string, kept: Kept, side: number, shadowed: boolean, radiusPx: number): void {
    const queue = this.jobs ?? (hasWorkers() ? existingWork() ?? work() : undefined);
    if (!queue) return;
    const stop = new AbortController();
    kept.asked = { side, stop };
    const { seed, how } = this.universe;
    const wish: GalaxyMatterAsk = { seed, how, address, ticks: written(kept.moment), revision: kept.revision, side, shadowed };
    heard(attemptAsync(
      () => queue.request<GalaxyMatterResult>(interstellarJobs, 'matter', wish, shadowed ? 'going' : 'screen', stop.signal, () => radiusPx),
      (why): AnswerFault => ({ kind: 'not-loaded', face: 'galaxy', why: String(why) }),
    ).then(made => {
      if (stop.signal.aborted) return;
      kept.asked = undefined;
      const result: Answer<readonly GalaxyMatter[]> = made.ok ? made.value.result : made;
      if (result.ok) { kept.parts = result.value; kept.fresh = true; }
      else kept.fault = result.error;
      this.wake();
    }), 'Matter of the galaxy at ' + address);
  }

  partsOf(home: StarHome, eye: Eye, out: FlatScene, tell: (fault: AnswerFault) => void, nebulae?: NebulaSpheres): GalaxyPart[] {
    const { address, galaxy, radiusM, distanceM } = home, flat = galaxy.stars?.tree, revision = this.revisionOf(address);
    this.seen.add(address);
    let kept = this.kept.get(address);
    if (!kept || kept.revision !== revision || eye.time - kept.moment > LASTS || kept.moment - eye.time > LASTS) {
      kept?.asked?.stop.abort();
      kept = { revision, moment: eye.time, parts: kept?.parts ?? [], fresh: false };
      this.kept.set(address, kept);
    }
    const radiusPx = radiusM * eye.focalPx / Math.max(distanceM, radiusM), wanted = sideFor(radiusPx), has = kept.parts[0];
    if (kept.fault) tell(kept.fault);
    else if (!kept.asked && !(has && kept.fresh && has.side >= wanted)) {
      if (has) this.ask(address, kept, wanted, wanted >= SHADOWED_SIDE, radiusPx);
      else this.ask(address, kept, FIRST_SIDE, false, radiusPx);
    }
    if (!flat || !kept.parts.length) return [];
    flat.select(cameraIn(home.camera, eye.frames, galaxy.frame), 2 / eye.focalPx);
    return kept.parts.slice(0, flat.frames.length).map((matter, system) => {
      const name = `${address}/${system}/${matter.side}${matter.shadowed ? '' : '/first'}/${revision}`;
      let held = this.trees.get(matter);
      if (held?.tree !== flat.tree) {
        const cells = new GalaxyCells(matter.peaks);
        this.trees.set(matter, held = { tree: flat.tree, cells, chip: new TreeOnChip(flat.tree, system, cells, name + '/tree') });
      }
      if (system === 0) held!.cells.hold(nebulae);
      held!.chip.sync();
      const frame = flat.frames[system]!;
      const { chip } = held!;
      return { galaxy: `${address}/${system}/${revision}`, side: matter.side, matter: out.volumes.hold({ key: name, revision: 0, data: matter.rows }), tree: out.volumes.hold(chip), treeRoom: chip.room,
        radius: matter.radius, mixture: matter.mixture, frame: out.space(frame), unitPc: frame.unitPc, lum: matter.lum };
    });
  }
}
