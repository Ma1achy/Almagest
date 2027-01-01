import type { Plan } from '../../../run/jobs/queue';

export interface EdgePlaneAsk {
  readonly k: number;
  readonly z: number;
  readonly W: number;
}

export interface EdgePlaneMade {
  readonly k: number;
  readonly texels: Uint32Array<ArrayBuffer>;
}

// source: ESTIMATE, one 752x423 edge-gas plane takes ~150 ms on one core; refined by Jobs measurements
export const edgePlanePlan = {
  id: 'nebula-edge',
  jobs: {
    plane: {
      estimateMs: 150,
      keep: 'edge-plane-1',
      key: ({ k, z, W }: EdgePlaneAsk) => `${W}|${k}|${z}`,
    },
  },
} satisfies Plan;
