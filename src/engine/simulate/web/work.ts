import { catalogueKey, openCatalogue, type Sky } from '../../../universe/catalogue';
import type { FarEntries, LatticeCell, Vec3 } from '../../../universe/interface';
import type { GalaxyCauses } from '../../../universe/census/causes';
import { TODAY, type Now } from '../../../universe/time/now';
import { FINEST } from '../../../universe/web/tree';
import type { JobSource } from '../../run/jobs/queue';

export interface WebTileAsk extends LatticeCell { seed: number; now?: Now; causes?: GalaxyCauses }

// source: tests/unit/engine/simulate/web/region.test.ts, the 93 tiles about two places make 17 fields with room for them and 199 with 30 MB
const FIELD_ROOM = 90e6;

let held: Sky | undefined;

export interface WebTile { rows: FarEntries; places: Float32Array<ArrayBuffer> }

export function webTile({ seed, level, cell, now = TODAY, causes }: WebTileAsk): WebTile {
  const key = catalogueKey(seed, causes);
  if (held?.key !== key) held = openCatalogue({ seed, causes, fieldRoom: FIELD_ROOM });
  return { rows: held.tileRows({ level, cell }, now), places: held.tileStands({ level, cell }, now) };
}

export function webRegion({ level, cell }: LatticeCell) {
  const [x, y, z] = cell.map(c => Math.floor(c * 2 ** (FINEST - level))) as Vec3;
  return (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0;
}

export const webTileName = ({ seed, level, cell, now = TODAY, causes }: WebTileAsk) => `${catalogueKey(seed, causes)}${now.eta === TODAY.eta ? '' : '@' + now.eta}/${level}/${cell.join('/')}`;

// source: 93 tiles in 3.3 s on an M3 under load, once their fields have room
export const webTileJobs = { id: 'web tiles', jobs: {
  tile: { estimateMs: 40, key: webTileName, sector: (ask: WebTileAsk) => webRegion(ask) / 2 ** 32, run: webTile },
} } satisfies JobSource;
