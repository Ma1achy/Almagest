import { failed, succeeded, type Result } from '../../core/result';
import { COARSEST } from '../address/field';
import type { Address } from '../interface';
import { isCellIndex } from '../rows';
import { DEEPEST } from './hosts';

export function catalogueAddress(key: string): Result<Address, { kind: 'not a galaxy of the catalogue'; key: string }> {
  const parts = key.split('/');
  if (parts.some(part => !/^-?\d+$/.test(part))) return failed({ kind: 'not a galaxy of the catalogue', key });
  const n = parts.map(Number);
  if (!n.slice(1, 4).every(isCellIndex) || n.length < 5 || n.length > 9 || !n.every(Number.isSafeInteger) || n[0]! < COARSEST || n[0]! > DEEPEST) return failed({ kind: 'not a galaxy of the catalogue', key });
  return succeeded({ level: n[0]!, cell: [n[1]!, n[2]!, n[3]!], path: n.slice(4) });
}
