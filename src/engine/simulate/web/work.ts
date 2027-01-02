import { requireCatalogueWork } from '../../../universe/catalogue/access';
import { sampleStands } from './stands';
import { succeeded, type Result } from '../../../core/result';
import { spacing } from '../../../universe/address/field';
import { checkTile, tileName, type CellFault } from '../../../universe/rows';
import { catalogueKey } from '../../../universe/catalogue/key';
import type { Sky } from '../../../universe/catalogue';
import { catalogueOf } from '../../../universe/catalogue/shared';
import type { FarEntries, LatticeCell, Vec3 } from '../../../universe/interface';
import type { CatalogueCauses } from '../../../universe/catalogue/cosmology';
import { TODAY, type Now } from '../../../universe/time/now';
import { FINEST } from '../../../universe/web/tree';
import type { JobSource } from '../../run/jobs/queue';

export interface WebTileAsk extends LatticeCell { seed: number; now?: Now; causes?: CatalogueCauses }

export interface WebTile { rows: FarEntries; places: Float32Array<ArrayBuffer> }

export type TileAnswer = Result<WebTile, CellFault>;

export function* catalogueTileSteps(sky: Sky, tile: LatticeCell, now: Now): Generator<void, TileAnswer> {
  requireCatalogueWork();
  const checked = checkTile(tile.cell, spacing(tile.level));
  if (!checked.ok) return checked;
  const rows = yield* sky.tileRowsSteps(tile, now);
  yield;
  const places = sky.tileStands(tile, now);
  return succeeded({ rows, places });
}

export function catalogueTile(sky: Sky, tile: LatticeCell, now: Now): TileAnswer {
  for (const steps = catalogueTileSteps(sky, tile, now);;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

export function webTile({ seed, level, cell, now = TODAY, causes }: WebTileAsk): TileAnswer {
  return catalogueTile(catalogueOf(seed, causes), { level, cell }, now);
}
const webTileSteps = ({ seed, level, cell, now = TODAY, causes }: WebTileAsk) => catalogueTileSteps(catalogueOf(seed, causes), { level, cell }, now);

// source: src/universe/web/tree.ts, the field that a tile's rows stand on, one for all tiles finer than the finest field
function fieldUnder({ level, cell }: LatticeCell, most = FINEST): LatticeCell {
  const own = Math.min(level, most);
  return { level: own, cell: cell.map(c => Math.floor(c / 2 ** (level - own))) as Vec3 };
}

// source: tests/unit/session/web/fields.test.ts, of the levels 6 to 9 for either number these two make the fewest fields and leave no tile near the eye waiting longer
const SHARED_LEVEL = 6, BOUND_LEVEL = 8;
// source: OURS, tiles that share the coarsest fields prefer one hand
export function webRegion(tile: LatticeCell) {
  const [x, y, z] = fieldUnder(tile, SHARED_LEVEL).cell;
  return (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0;
}
export const webFieldName = (tile: LatticeCell) => tileName(fieldUnder(tile));

export const webTileName = ({ seed, level, cell, now = TODAY, causes }: WebTileAsk) => `${catalogueKey(seed, causes)}${now.eta === TODAY.eta ? '' : '@' + now.eta}/${tileName({ level, cell })}`;

// source: a landing from cold in the twin, a hand's first tile makes the fields above it, up to 3 s, while the ground at the feet waits; it asks after each of so many ms whether something nearer waits
const SLICE_MS = 20;
// source: 93 tiles in 3.3 s on an M3 under load, once their fields have room
export const webTileJobs = { id: 'web tiles', jobs: {
  stands: { estimateMs: 40, keep: 'stands-1', run: sampleStands },
  tile: { estimateMs: 40, keep: 'tile-1', remember: true, key: webTileName,
    alone: (ask: WebTileAsk) => `web/${catalogueKey(ask.seed, ask.causes)}/${tileName(fieldUnder(ask, BOUND_LEVEL))}`, sector: (ask: WebTileAsk) => webRegion(ask) / 2 ** 32, run: webTile,
    steps: webTileSteps, sliceMs: () => SLICE_MS },
} } satisfies JobSource;
