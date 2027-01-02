import type { JobSource } from '../../../run/jobs/queue';
import { edgePlane, edgeShape } from '../edge-gas';
import { edgeTexels } from './planes';
import { edgePlanePlan, type EdgePlaneAsk, type EdgePlaneMade } from './work';

export function makeEdgePlane({ k, z, W }: EdgePlaneAsk): EdgePlaneMade {
  return { k, texels: edgeTexels(edgePlane(z, W), W * edgeShape(W).H) };
}

export const edgePlaneJobs = {
  id: edgePlanePlan.id,
  jobs: {
    plane: {
      ...edgePlanePlan.jobs.plane,
      run: makeEdgePlane,
    },
  },
} satisfies JobSource;
