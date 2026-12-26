/** Makes pages of ground. Each job says all that its page depends on. */
import '../../../makers/alien/ossar-code';
import { makePage } from './page';
import type { Land } from './relief';
import { worldFor } from '../../../engine/fields/near';

export interface PageJob { land: Land; radiusM: number; face: number; level: number; i: number; j: number }
export function pageOf(job: PageJob) {
  const w = worldFor(job.land, job.radiusM);
  const t = performance.now(), page = makePage(w, job.face, job.level, job.i, job.j);
  return { page, ms: performance.now() - t };
}
