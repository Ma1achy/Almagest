import { COARSEST, spacing } from '../../universe/address/field';
import type { TileBounds } from '../../engine/simulate/web/entries';
import { TILE, type LatticeCell, type Vec3 } from '../../universe/interface';

type TileWidths = number;
export const REACH: readonly TileWidths[] = [3, 3, 3, 3, 4, 6, 8];

export const SEA_REACH: readonly number[] = [3, 3, 3];

export const widthMpc = (level: number) => TILE * spacing(level);
export const reachMpc = (level: number, reach = REACH) => reach[level - COARSEST]! * widthMpc(level);
export const tileName = ({ level, cell }: LatticeCell) => `${level}/${cell[0]}/${cell[1]}/${cell[2]}`;

export function awayMpc({ level, cell }: LatticeCell, at: readonly number[], bounds?: TileBounds) {
  const w = widthMpc(level);
  let sum = 0;
  for (let a = 0; a < 3; a++) {
    const low = Math.min(cell[a]! * w, bounds?.loMpc[a] ?? Infinity);
    const high = Math.max((cell[a]! + 1) * w, bounds?.hiMpc[a] ?? -Infinity);
    sum += Math.max(0, low - at[a]!, at[a]! - high) ** 2;
  }
  return Math.sqrt(sum);
}

export interface Wanted extends LatticeCell { name: string }

export function tilesRound(places: readonly Vec3[], reach = REACH, from = COARSEST): Wanted[] {
  const found = new Map<string, Wanted>();
  for (let level = from; level < from + reach.length; level++) {
    const w = widthMpc(level), far = reach[level - from]! * w;
    for (const at of places) {
      // source: universe/rows cellIndex, lattice cells are 32-bit numbers
      const lo = at.map(x => Math.floor((x - far) / w)), hi = at.map(x => Math.floor((x + far) / w));
      if ([...lo, ...hi].some(i => (Math.abs(i) + 1) * TILE >= 2 ** 31)) continue;
      for (let x = lo[0]!; x <= hi[0]!; x++) for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) {
        const tile = { level, cell: [x, y, z] as Vec3 }, name = tileName(tile);
        if (!found.has(name) && awayMpc(tile, at) <= far) found.set(name, { ...tile, name });
      }
    }
  }
  return [...found.values()];
}
