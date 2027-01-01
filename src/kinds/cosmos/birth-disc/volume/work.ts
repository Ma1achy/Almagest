import type { FileFault } from '../../../../core/loading/held-file';
import type { Result } from '../../../../core/result';
import { work } from '../../../../engine/run/jobs/index';
import type { Plan } from '../../../../engine/run/jobs/queue';
import type { Birth } from '../../../../makers/cosmos/discs/planet-forming-disc';
import type { DiscGrid, DiscLight, LightAsk } from './grid';

// source: ESTIMATE, the queue measures both after their first run
export const discPlan = { id: 'birth-disc', jobs: {
  grid: { estimateMs: 1500, sliceMs: () => 8, keep: 'birth-disc-grid-1' },
  light: { estimateMs: 12000, sliceMs: () => 8, keep: 'birth-disc-light-1' },
} } satisfies Plan;

export const gridLaid = (birth: Birth) => work().request<Result<DiscGrid, FileFault>>(discPlan, 'grid', birth, 'screen');
export const lightLaid = (ask: LightAsk) => work().request<Result<DiscLight, FileFault>>(discPlan, 'light', ask, 'going');
