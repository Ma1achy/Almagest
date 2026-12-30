import { spacing } from '../../../universe/address/field';
import type { LatticeCell, Vec3 } from '../../../universe/interface';
import { COARSE_BLOCK_CELLS, coarseBandForLevel, coarseWebField } from '../../../universe/web/coarse-field';
import { standShares, standsPerOctant, tileMpc } from '../../../universe/web/stands';

export interface StandTile extends LatticeCell { octants: number[] }
interface StandAsk { seed: number; growth: number; tiles: StandTile[] }
export type Samples = Float64Array<ArrayBuffer>;
export const STAND_WORDS = 5;

export function standRegion(tile: LatticeCell) {
  const band = coarseBandForLevel(tile.level);
  const ratio = tileMpc(tile.level) / (spacing(band) * COARSE_BLOCK_CELLS);
  return [band, ...tile.cell.map(v => Math.floor(v * ratio))].join('/');
}

export function sampleOctant(seed: number, growth: number, tile: LatticeCell, octant: number): Samples {
  const wide = tileMpc(tile.level), corner = tile.cell.map(c => c * wide) as Vec3;
  const count = standsPerOctant(tile.level), band = coarseBandForLevel(tile.level), field = coarseWebField(seed);
  const rows = new Float64Array(STAND_WORDS * count);
  for (let n = 0; n < count; n++) {
    const share = standShares(seed, tile, octant, n);
    const qMpc: Vec3 = [corner[0] + share[0] * wide, corner[1] + share[1] * wide, corner[2] + share[2] * wide];
    const coarse = field.sampleAt(qMpc, band, growth);
    const at = n * STAND_WORDS;
    for (let axis = 0; axis < 3; axis++) rows[at + axis] = coarse.displacedMpc[axis]! - corner[axis]!;
    rows[at + 3] = coarse.densityWeight;
    rows[at + 4] = share[0] + share[1] + share[2];
  }
  return rows;
}

export function sampleStands({ seed, growth, tiles }: StandAsk) {
  return tiles.map(tile => tile.octants.map(octant => sampleOctant(seed, growth, tile, octant)));
}
