import type { Plan } from '../../../../run/jobs/queue';
import type { SpaceView } from '../../../../simulate/light/lens/metric';

export interface SpaceBandAsk {
  readonly of: string;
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
      keep: 'space-band-1',
      // source: OURS, the ways of a band follow from the picture, the step and the row, so the question is named by those and by the view
      ofView: true,
      key: ({ of }: SpaceBandAsk) => of,
      move: ({ ways }: SpaceBandAsk) => [ways.buffer],
    },
  },
} satisfies Plan;
