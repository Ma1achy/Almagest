import { failed, succeeded, type Result } from '../core/result';
import { TILE, type Address, type LatticeCell, type FarEntries, type Vec3 } from './interface';

export const isCellIndex = (index: number) => index === (index | 0);
export type CellFault = { kind: 'cell'; index: number; message: string };
export function cellIndex(index: number): Result<number, CellFault> {
  if (!isCellIndex(index)) return failed({ kind: 'cell', index, message: 'Outside the catalogue. Cell numbers must fit in 32 signed bits.' });
  return succeeded(index);
}

export function checkTile(cell: Vec3, spacingMpc: number): Result<void, CellFault> {
  for (const index of cell) {
    const first = cellIndex(index * TILE);
    if (!first.ok) return first;
    const corner = cellIndex(Math.floor(index * TILE * spacingMpc));
    if (!corner.ok) return corner;
  }
  return succeeded(undefined);
}

export function compareAddress(a: Address, b: Address) {
  const cell = a.level - b.level || a.cell[0] - b.cell[0] || a.cell[1] - b.cell[1] || a.cell[2] - b.cell[2];
  if (cell) return cell;
  const count = Math.min(a.path.length, b.path.length);
  for (let i = 0; i < count; i++) if (a.path[i] !== b.path[i]) return a.path[i]! - b.path[i]!;
  return a.path.length - b.path.length;
}

export const tileName = ({ level, cell }: LatticeCell) => `${level}/${cell[0]}/${cell[1]}/${cell[2]}`;
export const keyOf = (a: Address) => `${tileName(a)}/${a.path.join('/')}`;
export const addressRow = (e: Pick<FarEntries, 'address'>, i: number): Address => ({ level: e.address[7 * i]!, cell: [e.address[7 * i + 1]!, e.address[7 * i + 2]!, e.address[7 * i + 3]!], path: [...e.address.subarray(7 * i + 4, 7 * i + 7)].filter(v => v >= 0) });
