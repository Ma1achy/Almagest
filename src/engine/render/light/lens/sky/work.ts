import type { Plan } from '../../../../run/jobs/queue';
import type { SpaceView } from '../../../../simulate/light/lens/metric';

export interface SpaceBandAsk {
  readonly id: number;
  readonly view: SpaceView;
  readonly ways: Float64Array<ArrayBuffer>;
}

export interface SpaceBandMade {
  readonly rays: Float32Array<ArrayBuffer> | null;
}

// source: ESTIMATE, 24 rows of space-time geodesic rays take ~60 ms on one core; refined by Jobs measurements
export const spaceMapPlan = {
  id: 'light-lens/space-map',
  jobs: {
    band: {
      estimateMs: 60,
      key: ({ id }: SpaceBandAsk) => String(id),
      move: ({ ways }: SpaceBandAsk) => [ways.buffer],
    },
  },
} satisfies Plan;
