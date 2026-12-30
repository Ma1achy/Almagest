import type { Vec3 } from '../../../../../../../core/physics/frames/coordinates';
import { broken, failed, succeeded } from '../../../../../../../core/result';
import { isPlace, type StarPlace } from '../../../../../../../universe/address';
import type { Answer } from '../../../../../../../universe/address/faces';
import { placeKey } from '../../../../../../../universe/address/place-key';
import { DRIFTER_RANK_OFFSET, drifterCellOf, isDrifterCell } from '../../../../../../../universe/births/drifters';
import { vtCellSize, VT_LEVEL_MAX } from '../../../../../../../universe/web/lattice';
import { MIN_STAR_MASS_SUNS } from '../../../../../../../universe/ages/stellar-track';
import type { StarBlock, StarCell, StellarBranches, StellarSum, TreeStar, DrifterNear } from '../../gives';

export interface StarBlocks {
  readonly unitPc: number;
  member(place: StarPlace): Answer<TreeStar>;
  block: StellarBranches['block'];
}

export function totalOf(rows: readonly (TreeStar | StellarSum)[]): StellarSum {
  let count = 0, massSun = 0, lightLsunR = 0;
  for (const row of rows) {
    count += 'count' in row ? row.count : 1;
    massSun += row.massSun;
    lightLsunR += row.lightLsunR;
  }
  return { count, massSun, lightLsunR };
}

export function countedBlock(read: (level: number, x: number, y: number, z: number) => readonly TreeStar[]): StellarBranches['block'] {
  return (level, x, y, z): Answer<StarBlock> => {
    if (!isPlace([level, x, y, z, 0]) || !level && (x || y || z)) {
      return failed({ kind: 'outside-law', law: 'star-tree', says: 'Invalid star block. Use zeroes for the bright catalogue or a lattice level and three whole coordinates.' });
    }
    const stars = read(level, x, y, z);
    return succeeded({ ...totalOf(stars), stars });
  };
}

export function cellDrifter(galaxy: string, drifter: StellarBranches['drifter'], level: number, cell: Vec3): StarCell['drifter'] {
  return (slot): Answer<DrifterNear> => {
    const star = drifterCellOf([level, ...cell, 0], slot);
    if (!Number.isSafeInteger(slot) || star[4] !== DRIFTER_RANK_OFFSET + slot) {
      return failed({ kind: 'outside-law', law: 'drifter', says: 'Choose a whole slot within the free-floating world ranks.' });
    }
    if (!isDrifterCell(star)) return failed({ kind: 'nothing-there', address: galaxy, what: 'drifter at this level' });
    return drifter(placeKey({ galaxy, star }));
  };
}

function* samples(level: number, cell: Vec3, end: number, count: number) {
  for (let i = 0; i < count; i++) {
    for (let depth = level; depth <= end; depth++) {
      const size = 2 ** (depth - level);
      if (i >= size ** 3) continue;
      const at = (axis: number) => {
        let index = cell[axis]!, bits = i >> axis;
        for (let j = level; j < depth; j++, bits >>= 3) index = 2 * index + (bits & 1);
        return index;
      };
      yield [depth, at(0), at(1), at(2)] as const;
    }
  }
}

export function resolveBlock(field: StarBlocks, level: number, cell: Vec3, budget: StellarSum, leaf: boolean, upperMassSun: number) {
  const rows: TreeStar[] = [];
  let { count, massSun, lightLsunR } = budget;
  if (level < 1 || count < 2) return { rows, rest: budget };
  const edgePc = vtCellSize(level) * field.unitPc;
  let tried = 0;
  const end = leaf ? VT_LEVEL_MAX : level;
  for (const at of samples(level, cell, end, leaf ? count : 1)) {
    const block = field.block(...at);
    if (!block.ok) return broken('A populated cell must have valid block coordinates.');
    for (const star of block.value.stars) {
      if (star.atPc.some((n, i) => Math.floor(n / edgePc) !== cell[i])) continue;
      const remain = massSun - star.massSun;
      if (count <= 1 || star.lightLsunR >= lightLsunR || remain < (count - 1) * MIN_STAR_MASS_SUNS ||
          remain > (count - 1) * upperMassSun) continue;
      rows.push(star);
      count--;
      massSun = remain;
      lightLsunR -= star.lightLsunR;
    }
    tried += Math.max(1, block.value.count);
    if (count === 1 || tried >= budget.count) break;
  }
  return { rows, rest: { count, massSun, lightLsunR } };
}

export function ownerOf(cells: readonly StarCell[], level: number, x: number, y: number, z: number) {
  let layer = cells;
  while (layer.length && layer[0]!.level <= level) {
    const step = 2 ** (level - layer[0]!.level);
    const cell = layer.find(({ cell: [a, b, c] }) => a === Math.floor(x / step) && b === Math.floor(y / step) && c === Math.floor(z / step));
    if (!cell || step === 1) return cell;
    layer = cell.children();
    if (!layer.length) return cell;
  }
  return undefined;
}
