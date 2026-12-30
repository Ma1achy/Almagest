import { failed, succeeded } from '../../../../core/result';
import { HEAD, hottest, ROW } from '../../../../engine/render/volume/holes/rows';
import type { SeenHole } from '../../../../engine/render/volume/holes/seen';
import type { Answer } from '../../../../universe/address/faces';
import { makeTables, reachRg, type HoleDisc } from '../index';

export type DiscRows = Pick<SeenHole, 'rows' | 'hottestK' | 'reachRg'>;

export async function discRows(disc: HoleDisc, moment: bigint): Promise<Answer<DiscRows>> {
  const made = await makeTables(disc);
  if (!made.ok) return failed({ kind: 'not-loaded', face: 'hole-records', why: made.error.message });
  const rows = new Float32Array(4 * ROW.all);
  rows.set(made.value.rows());
  rows[HEAD.indexOf('contrast')] = 1;
  rows.set(made.value.law(), 4 * ROW.law);
  rows.set(made.value.clocks(moment), 4 * ROW.clocks);
  made.value.free();
  return succeeded({ rows, hottestK: hottest(rows), reachRg: reachRg(disc) });
}
