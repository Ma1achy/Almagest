import { requireCatalogueWork } from '../../../universe/catalogue/access';
import { sampleStands } from './stands';
import { succeeded, type Result } from '../../../core/result';
import { spacing } from '../../../universe/address/field';
import { checkTile, tileName, type CellFault } from '../../../universe/rows';
import { catalogueKey } from '../../../universe/catalogue/key';
import { openCatalogue, type Sky } from '../../../universe/catalogue';
import type { FarEntries, LatticeCell, Vec3 } from '../../../universe/interface';
import type { CatalogueCauses } from '../../../universe/catalogue/cosmology';
import { TODAY, type Now } from '../../../universe/time/now';
import { FINEST } from '../../../universe/web/tree';
import type { JobSource } from '../../run/jobs/queue';

export interface WebTileAsk extends LatticeCell { seed: number; now?: Now; causes?: CatalogueCauses }

// source: tests/unit/engine/simulate/web/region.test.ts, the 93 tiles about two places make 17 fields with room for them and 199 with 30 MB
const FIELD_ROOM = 90e6;

let held: Sky | undefined;

export interface WebTile { rows: FarEntries; places: Float32Array<ArrayBuffer> }

export type TileAnswer = Result<WebTile, CellFault>;

export function* catalogueTileSteps(sky: Sky, tile: LatticeCell, now: Now): Generator<void, TileAnswer> {
  requireCatalogueWork();
  const checked = checkTile(tile.cell, spacing(tile.level));
  if (!checked.ok) return checked;
  const rows = yield* sky.tileRowsSteps(tile, now);
  yield;
  return succeeded({ rows, places: sky.tileStands(tile, now) });
}

export function catalogueTile(sky: Sky, tile: LatticeCell, now: Now): TileAnswer {
  for (const steps = catalogueTileSteps(sky, tile, now);;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

export function webCatalogue(seed: number, causes?: CatalogueCauses) {
  const key = catalogueKey(seed, causes);
  if (held?.key !== key) held = openCatalogue({ seed, causes, fieldRoom: FIELD_ROOM });
  return held;
}

export function webTile({ seed, level, cell, now = TODAY, causes }: WebTileAsk): TileAnswer {
  return catalogueTile(webCatalogue(seed, causes), { level, cell }, now);
}
const webTileSteps = ({ seed, level, cell, now = TODAY, causes }: WebTileAsk) => catalogueTileSteps(webCatalogue(seed, causes), { level, cell }, now);

export function webRegion({ level, cell }: LatticeCell) {
  const [x, y, z] = cell.map(c => Math.floor(c * 2 ** (FINEST - level))) as Vec3;
  return (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0;
}

export const webTileName = ({ seed, level, cell, now = TODAY, causes }: WebTileAsk) => `${catalogueKey(seed, causes)}${now.eta === TODAY.eta ? '' : '@' + now.eta}/${tileName({ level, cell })}`;

// source: a landing from cold in the twin, a hand's first tile makes the fields above it, up to 3 s, while the ground at the feet waits; it asks after each of so many ms whether something nearer waits
const SLICE_MS = 20;
// source: 93 tiles in 3.3 s on an M3 under load, once their fields have room
export const webTileJobs = { id: 'web tiles', jobs: {
  stands: { estimateMs: 40, keep: 'stands-1', run: sampleStands },
  tile: { estimateMs: 40, keep: 'tile-1', remember: true, key: webTileName, sector: (ask: WebTileAsk) => webRegion(ask) / 2 ** 32, run: webTile,
    steps: webTileSteps, sliceMs: () => SLICE_MS },
} } satisfies JobSource;
