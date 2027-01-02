import { scale } from '../../../../core/math/vec';
import { convert, positionAt, type Frame, type Vec3 } from '../../../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../core/result';
import type { GasLevels } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import type { Answer } from '../../../../universe/address/faces';
import { VtNodeWord } from '../layout';
import type { VtTree } from '../tree';

const channels = ['gasMsun', 'largeDustMsun', 'smallDustMsun', 'verySmallDustMsun', 'darkMsun', 'lightLsun'] as const;
type Inventory = Record<typeof channels[number], number>;

export interface VolumeCell extends Inventory {
  readonly node: number;
  readonly level: number;
  readonly centrePc: Vec3;
  readonly widthPc: number;
}

export function volumeLevels(tree: VtTree, part: Frame, galaxy: Frame, field: GasLevels) {
  function read(node: number): Answer<VolumeCell> {
    const { lo, edge } = tree.box(node);
    const centre = positionAt(part, lo.map(x => x + edge / 2) as Vec3);
    const centrePc = scale(convert(centre, galaxy).offset, galaxy.unitPc);
    const widthPc = edge * part.unitPc, volumePc3 = widthPc ** 3;
    const sample = field.gas(centrePc, widthPc);
    if (!sample.ok) return sample;
    const gas = sample.value;
    return succeeded({
      node, level: tree.level(node), centrePc, widthPc,
      gasMsun: gas.gasMsunPc3 * volumePc3, darkMsun: gas.darkMsunPc3 * volumePc3,
      largeDustMsun: gas.largeDustMsunPc3 * volumePc3, smallDustMsun: gas.smallDustMsunPc3 * volumePc3,
      verySmallDustMsun: gas.verySmallDustMsunPc3 * volumePc3, lightLsun: gas.lightLsunPc3 * volumePc3,
    });
  }

  function children(parent: VolumeCell): Answer<VolumeCell[]> {
    const first = tree.word(parent.node, VtNodeWord.child);
    const cells: VolumeCell[] = [];
    if (!first) return succeeded(cells);
    for (let i = 0; i < 8; i++) {
      const cell = read(first + i);
      if (!cell.ok) return cell;
      cells.push(cell.value);
    }
    for (const key of channels) {
      const total = cells.reduce((sum, cell) => sum + cell[key], 0);
      if (total > 0) {
        for (const cell of cells) cell[key] = parent[key] * (cell[key] / total);
      } else if (parent[key] !== 0) {
        return failed({ kind: 'outside-law', law: 'volume', says: 'Resolve ' + key + ' in the children before sharing this cell.' });
      }
    }
    return succeeded(cells);
  }
  return { read, children };
}
