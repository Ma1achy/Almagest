/** Makes pages of ground. Each job says all that its page depends on. */
import '../../../makers/alien/ossar-code';
import { samplePatch } from './patch';
import { makePage } from './page';
import type { Land } from './relief';
import { worldFor } from '../../../engine/fields/near';

export interface PageJob { land: Land; radiusM: number; face: number; level: number; i: number; j: number; side?: number }
export function pageOf(job: PageJob) {
  const w = worldFor(job.land, job.radiusM);
  const t = performance.now();
  const page = job.side ? samplePatch(w, job, job.side) : makePage(w, job.face, job.level, job.i, job.j);
  return { page, ms: performance.now() - t };
}
