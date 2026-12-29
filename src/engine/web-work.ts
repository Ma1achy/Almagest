/** One tile of the catalogue's galaxies, made away from the picture. */
import { openCatalogue, type Sky } from '../universe/catalogue';
import type { LatticeCell } from '../universe/interface';
import type { JobSource } from './jobs';

export interface WebTileAsk extends LatticeCell { seed: number }

let held: { seed: number; sky: Sky } | undefined;

export function webTile({ seed, level, cell }: WebTileAsk) {
  if (held?.seed !== seed) held = { seed, sky: openCatalogue({ seed }) };
  return held.sky.tileRows({ level, cell });
}

export const webTileName = ({ seed, level, cell }: WebTileAsk) => `${seed}/${level}/${cell.join('/')}`;

// source: one tile on an M3 under load, 0 to 35 ms at levels 11 and 12, 0.1 to 1.3 s at levels 6 to 10, where its fields are made
export const webTileJobs = { id: 'web tiles', jobs: {
  tile: { estimateMs: 400, key: webTileName, run: webTile },
} } satisfies JobSource;
