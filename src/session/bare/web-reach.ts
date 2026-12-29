/** Which tiles of the catalogue belong to the web round a place: a tile's reach follows from its width, so what is drawn of the web follows its size on the picture. */
import { COARSEST, spacing } from '../../universe/field';
import { TILE, type LatticeCell, type Vec3 } from '../../universe/interface';

/** How far each level of tiles reaches, in widths of its own tiles, from level 6 (512 Mpc, great haloes alone) to 12 (8 Mpc, all). */
export const REACH: readonly number[] = [3, 3, 3, 3, 4, 6, 8];

export const SEA_REACH: readonly number[] = [3, 3, 3];

export const widthMpc = (level: number) => TILE * spacing(level);
export const reachMpc = (level: number, reach = REACH) => reach[level - COARSEST]! * widthMpc(level);
export const tileName = ({ level, cell }: LatticeCell) => `${level}/${cell[0]}/${cell[1]}/${cell[2]}`;

/** From a place to the nearest point of a tile, Mpc. */
export function awayMpc({ level, cell }: LatticeCell, at: readonly number[]) {
  const w = widthMpc(level);
  let sum = 0;
  for (let a = 0; a < 3; a++) sum += Math.max(0, cell[a]! * w - at[a]!, at[a]! - (cell[a]! + 1) * w) ** 2;
  return Math.sqrt(sum);
}

export interface Wanted extends LatticeCell {
  name: string;
  /** Lowest is made first: nearest in widths of its own, and of those the coarse ones. */ rank: number;
}

/** The tiles within reach of a place, and of the place one will be, the first to make first. */
export function tilesRound(places: readonly Vec3[], reach = REACH, from = COARSEST): Wanted[] {
  const found = new Map<string, Wanted>();
  for (let level = from; level < from + reach.length; level++) {
    const w = widthMpc(level), far = reach[level - from]! * w;
    for (const at of places) {
      // source: universe/rows cellIndex, lattice cells are 32-bit numbers
      const lo = at.map(x => Math.floor((x - far) / w)), hi = at.map(x => Math.floor((x + far) / w));
      if ([...lo, ...hi].some(i => (Math.abs(i) + 1) * TILE >= 2 ** 31)) continue;
      for (let x = lo[0]!; x <= hi[0]!; x++) for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) {
        const tile = { level, cell: [x, y, z] as Vec3 }, away = awayMpc(tile, at);
        if (away > far) continue;
        // The tiles the place is in, then ring by ring.
        const widths = away / w, rank = (away ? 1 + Math.floor(widths) : 0) + (level - from) / 8 + (widths % 1) / 64, name = tileName(tile);
        const had = found.get(name);
        if (!had) found.set(name, { ...tile, name, rank });
        else if (rank < had.rank) had.rank = rank;
      }
    }
  }
  return [...found.values()].sort((a, b) => a.rank - b.rank || (a.name < b.name ? -1 : 1));
}
