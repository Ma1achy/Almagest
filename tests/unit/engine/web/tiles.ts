/** Made-up tiles of the right shape, for tests of how the web is held: no universe's. */
import { blank } from '../../../../src/universe/catalogue/entries';
import { spacing } from '../../../../src/universe/address/field';
import { ENTRY_BYTES, TILE, type FarEntries, type LatticeCell } from '../../../../src/universe/interface';

/** Galaxies of a tile of levels 6 to 12. */
const MANY = [1, 2, 4, 4, 4, 6, 8];

export function testRows({ level, cell }: LatticeCell, many = MANY[level - 6]!): FarEntries {
  const rows = blank(many), view = new DataView(rows.gpu), width = TILE * spacing(level);
  let state = (level * 73856093 ^ cell[0] * 19349663 ^ cell[1] * 83492791 ^ cell[2] * 2654435761) >>> 0;
  const draw = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < many; i++) {
    for (let a = 0; a < 3; a++) {
      const x = (cell[a]! + draw()) * width, whole = Math.round(x);
      view.setInt32(i * ENTRY_BYTES + 4 * a, whole, true);
      rows.offset[3 * i + a] = x - whole;
      rows.address[7 * i + 1 + a] = Math.floor(x / spacing(level));
    }
    rows.address[7 * i] = level;
    rows.address[7 * i + 4] = i;
    rows.address[7 * i + 5] = rows.address[7 * i + 6] = -1;
    rows.name[2 * i] = state;
    rows.rank[i] = 4e9 * 2 ** (12 - level) * (1 + draw());
    rows.light[8 * i + 4] = 1e8 * (1 + draw());
  }
  return rows;
}
