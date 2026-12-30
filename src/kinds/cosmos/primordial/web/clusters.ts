import type { Vector3 } from '../../../../core/math/vec';
import type { Plan } from '../../../../engine/run/jobs/queue';
import type { Common } from '../../../../universe/common';

export interface ClusterRegion {
  readonly seed: number;
  readonly how: Common;
  readonly cornerMpc: Vector3;
  readonly wideMpc: number;
  readonly redshift: number;
}

export function clusterRegion(seed: number, how: Common, view: string | undefined, eyeMpc: Vector3, redshift: number): ClusterRegion {
  const gas = view === 'primordial/web-gas';
  const wideMpc = gas ? 24 : 16, stepMpc = Math.max(16, wideMpc * 0.5);
  const cornerMpc = eyeMpc.map(atMpc => Math.floor(atMpc / stepMpc) * stepMpc - wideMpc * 0.5) as Vector3;
  return { seed, how, cornerMpc, wideMpc, redshift };
}

export const clusterJobs = { id: 'primordial/clusters', jobs: {
  // source: the seed 21 spring-air twin CPU profile in .job/profile-third-before
  region: { estimateMs: 8600, remember: true, sliceMs: () => 4 },
  mean: { estimateMs: 40, remember: true },
} } satisfies Plan;
