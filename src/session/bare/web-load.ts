import type { Sky } from '../../universe/catalogue';
import { pickRows } from '../../universe/entries';
import { ENTRY_BYTES, type FarEntries, type LatticeCell } from '../../universe/interface';
import { loadWeb } from '../flight-load';

export type Mpc = [number, number, number];

/** One ball of the web to make; `earlier`: the balls of the same radius that were made before it. */
export interface WebBall { centreMpc: Mpc; earlier: readonly Mpc[] }

/** The rows of a tile that no earlier ball held. */
function fresh(rows: FarEntries, earlier: readonly Mpc[], radiusMpc: number) {
  if (!earlier.length) return rows;
  const words = new DataView(rows.gpu), kept: number[] = [];
  for (let i = 0; i < rows.count; i++) {
    // source: universe/interface FarEntries, the cell in words 0-2 and the place in it in `offset`; one cell is 1 Mpc
    const at = [0, 1, 2].map(a => words.getInt32(i * ENTRY_BYTES + 4 * a, true) + rows.offset[3 * i + a]!);
    if (!earlier.some(c => Math.hypot(at[0]! - c[0], at[1]! - c[1], at[2]! - c[2]) <= radiusMpc)) kept.push(i);
  }
  return kept.length === rows.count ? rows : pickRows(rows, kept);
}

/** The galaxies of a ball as whole tiles of the catalogue, each galaxy once over all balls. This is what the engine is given of the web. */
export function loadBall(sky: Sky, { centreMpc, earlier }: WebBall, radiusMpc: number, tile: (key: LatticeCell, rows: FarEntries) => void) {
  loadWeb(sky, 'Web', () => performance.now(), (cell, rows) => {
    const own = fresh(rows, earlier, radiusMpc);
    if (own.count) tile(cell, own);
  }, radiusMpc, centreMpc);
}
