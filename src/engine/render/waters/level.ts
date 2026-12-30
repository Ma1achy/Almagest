import { attemptAsync, succeeded } from '../../../core/result';
import type { Jobs, Reason } from '../../run/jobs/queue';
import { webTileJobs } from '../../simulate/web/work';
import { standRegion, type Samples } from '../../simulate/web/stands';
import type { CameraState } from '../camera/flight/state';
import { UNIVERSE_CELL_PC } from '../../../core/physics/frames/coordinates';
import type { FlatSpace } from '../debug-picture/scene';
import { classifyFrustum, webFrustum, type Frustum, type WebSelection } from '../level/web';
import type { SeaTile, WebSea } from '../web/sea';
import { mpcToMetres } from '../../simulate/web/entries';
import type { Cell, WorldLevel } from '../level/world';

interface SeaCell extends Cell { tile: SeaTile; octants: number[] }

const WHOLE = 255;

function* visibleSea(sea: WebSea, frustum: Frustum, includingUnmade = false) {
  for (const tile of sea.shown) {
    if (tile.covered === WHOLE || !sea.density(tile.level) || !includingUnmade && !sea.standsReady(tile)) continue;
    const octants: number[] = [];
    for (let octant = 0; octant < 8; octant++)
      if (!(tile.covered >> octant & 1) && classifyFrustum(sea.box(tile, octant), frustum) > 0) octants.push(octant);
    if (octants.length) yield { address: `sea/${tile.name}`, tile, octants };
  }
}

export function prepareStands(sea: WebSea, frustum: Frustum, jobs: Jobs, wake?: () => void) {
  const regions = new Map<string, { cells: SeaCell[]; reason: Reason }>();
  sea.waitingForSamples = false;
  for (const part of visibleSea(sea, frustum, true)) {
    const { tile } = part;
    const missing = sea.missing(tile);
    sea.waitingForSamples ||= missing;
    part.octants = sea.askSamples(tile, part.octants);
    if (!part.octants.length) continue;
    const key = standRegion(tile);
    const group = regions.get(key) ?? { cells: [], reason: 'going' };
    group.cells.push(part);
    if (missing) group.reason = 'frame';
    regions.set(key, group);
  }
  const growth = sea.growthFactor;
  const ready = Promise.all([...regions.values()].map(async ({ cells, reason }) => {
    const tiles = cells.map(({ tile: { level, cell }, octants }) => ({ level, cell, octants }));
    const samples = await attemptAsync(() => jobs.request<Samples[][]>(webTileJobs, 'stands', { seed: sea.seed, growth, tiles }, reason),
      cause => ({ kind: 'web samples' as const, message: String(cause) }));
    for (const [i, { tile, octants }] of cells.entries()) {
      sea.releaseSamples(tile, octants, growth);
      if (samples.ok) for (const [j, octant] of octants.entries()) {
        sea.keepSamples(tile, octant, samples.value[i]![j]!, growth);
      }
    }
    if (samples.ok) wake?.();
    return samples;
  })).then(answers => answers.find(answer => !answer.ok) ?? succeeded(answers.length));
  return ready;

}

export function seaLevel(sea: WebSea, space: FlatSpace, camera: CameraState, selection: WebSelection): WorldLevel<SeaCell> {
  let frustum: Frustum | undefined;
  return {
    steady: true,
    *here(_, eye) {
      frustum = webFrustum(camera, eye.frames, space, sea.originCell);
      yield* visibleSea(sea, frustum);
    },
    size({ tile }) {
      const away = Math.hypot(...tile.corner.map((x, a) => x + tile.wide / 2 - sea.originCell[a]! - frustum!.eyeMpc[a]!));
      return { distanceM: mpcToMetres(Math.max(away, 1 / UNIVERSE_CELL_PC)), radiusM: mpcToMetres(tile.wide * Math.sqrt(3) / 2), errorM: 0 };
    },
    children: () => [],
    flat({ tile, octants }, _, out) {
      if (out.litStars) (selection.seaCells ??= []).push({ tile, octants });
      if (!out.marksLayer('marks')) return;
      const at = out.space(space.frame, space.cell), stands = selection.stands ??= [];
      for (const octant of octants) {
        const block = sea.block(tile, octant, at);
        stands.push(block);
        out.beside?.push({ slot: block.slot, level: 'sea', address: `sea/${tile.name}/${octant}`, words: block.words });
        selection.drawnMarks += block.count;
        selection.standsFor += Math.round(block.number);
      }
    },
  };
}
