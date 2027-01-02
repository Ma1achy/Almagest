import { work } from '../../../../engine/run/jobs/index';
import type { Plan } from '../../../../engine/run/jobs/queue';
import type { Sums } from '../../../../engine/simulate/light/visible-bands';
import { atOnce } from '../../../../makers/cosmos/galaxy/slices';
import type { Ring } from '../../../../universe/systems/record';
import { ringsOf } from '../record';
import { slabs, type Slabs } from '../slab';
import type { Rings } from '../systems';
import { common, ready, type Ready } from '../table';

export interface RingJob { ring: Ring; radiusM: number; sums: Sums; across: readonly [number, number]; mu0s: readonly number[]; lit: number }
export interface RingWork { rings: Rings; sheets: Ready[]; commons: Float32Array<ArrayBuffer>[]; slabs: Slabs[] }

function* ringSteps(j: RingJob): Generator<void, RingWork> {
  const rings = ringsOf(j.ring, j.radiusM), sheets: Ready[] = [], commons: RingWork['commons'] = [], layers: Slabs[] = [];
  for (const sheet of rings.sheets) {
    sheets.push(ready(sheet, j.sums, j.across[sheets.length ? 1 : 0]));
    yield;
  }
  for (const sheet of sheets) { commons.push(common(sheet, j.mu0s)); yield; }
  for (const cosine of j.mu0s.slice(0, j.lit)) layers.push(yield* slabs(cosine));
  return { rings, sheets, commons, slabs: layers };
}

export function layRings(j: RingJob): RingWork {
  return atOnce(ringSteps(j));
}

// source: tools/perf/arrivals.test.ts, Saturn
export const ringPlan = { id: 'ring', jobs: {
  rings: { estimateMs: 400, keep: 'rings-1', remember: true },
} } satisfies Plan;

export async function ringsLaid(j: RingJob): Promise<RingWork> {
  return typeof Worker === 'undefined' ? layRings(j) : work().request(ringPlan, 'rings', j, 'screen');
}
