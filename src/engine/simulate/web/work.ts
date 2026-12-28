import { openCatalogue, type Sky } from '../../../universe/catalogue';
import type { FarEntries, LatticeCell, Vec3 } from '../../../universe/interface';
import { FINEST } from '../../../universe/web/tree';
import type { JobSource } from '../../run/jobs/queue';

export interface WebTileAsk extends LatticeCell { seed: number }

// source: tests/unit/engine/simulate/web/region.test.ts, the 93 tiles about two places make 17 fields with room for them and 199 with 30 MB
const FIELD_ROOM = 90e6;

let held: { seed: number; sky: Sky } | undefined;

export interface WebTile { rows: FarEntries; places: Float32Array<ArrayBuffer> }

export function webTile({ seed, level, cell }: WebTileAsk): WebTile {
  if (held?.seed !== seed) held = { seed, sky: openCatalogue({ seed, fieldRoom: FIELD_ROOM }) };
  return { rows: held.sky.tileRows({ level, cell }), places: held.sky.tileStands({ level, cell }) };
}

export function webRegion({ level, cell }: LatticeCell) {
  const [x, y, z] = cell.map(c => Math.floor(c * 2 ** (FINEST - level))) as Vec3;
  return (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0;
}

export const webTileName = ({ seed, level, cell }: WebTileAsk) => `${seed}/${level}/${cell.join('/')}`;

// source: 93 tiles in 3.3 s on an M3 under load, once their fields have room
export const webTileJobs = { id: 'web tiles', jobs: {
  tile: { estimateMs: 40, key: webTileName, sector: (ask: WebTileAsk) => webRegion(ask) / 2 ** 32, run: webTile },
} } satisfies JobSource;
