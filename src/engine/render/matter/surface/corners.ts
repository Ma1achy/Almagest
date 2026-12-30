import type { MaterialRow } from '../../../../core/physics/matter/types';
import { gridFaces } from '../../debug-picture/surface/sphere';
import type { GroundSamples } from '../gives';
import { DEPOSIT_WORDS, GROUND_SIDE, nodeFields } from './soil';

export interface CornerShares {
  rows: readonly (MaterialRow | null)[];
  pebbles?: MaterialRow;
  fields?: readonly Float32Array[];
  deposits?: readonly Float32Array[];
  shares: readonly Float32Array[];
}
const corners: number[][] = [];
gridFaces(GROUND_SIDE, (a,b,c) => corners.push([a,b,c]));

export function cornerShares(page: Pick<GroundSamples, 'names' | 'shares' | 'rows'>, rows: CornerShares['rows'], triangle: number, deposits?: Float32Array): CornerShares {
  const width = page.names.length;
  return {
    pebbles: rows[width] ?? undefined,
    fields: page.rows && corners[triangle]!.map(i => nodeFields(page.rows!, i)),
    deposits: deposits && corners[triangle]!.map(i => deposits.subarray(i * DEPOSIT_WORDS, (i + 1) * DEPOSIT_WORDS)),
    rows: rows.slice(0, width),
    shares: corners[triangle]!.map(i => page.shares.subarray(width * i, width * (i + 1))),
  };
}
