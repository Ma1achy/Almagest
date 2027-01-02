import { work } from '../../../engine/run/jobs/index';
import type { Plan } from '../../../engine/run/jobs/queue';
import type { TailAsk } from '../../../makers/cosmos/small-bodies/tails/axes';
import type { DustTail } from '../../../makers/cosmos/small-bodies/tails/dust';

// source: ESTIMATE, the queue measures it after the first run
export const tailPlan = { id: 'comet-tails', jobs: { dust: { estimateMs: 1500, sliceMs: () => 8, keep: 'comet-tail-1' } } } satisfies Plan;

export const dustLaid = (ask: TailAsk) => work().request<DustTail>(tailPlan, 'dust', ask, 'screen');
