import { succeeded, type Result } from '../../../../core/result';
import { work } from '../../../../engine/run/jobs/index';
import type { Plan } from '../../../../engine/run/jobs/queue';
import { loadYoungStarFlow, type StoredFlowFault } from '../../../../makers/cosmos/jets/stored-flow';
import { flowBricks, type FlowBricks } from './bricks';

export async function layFlow(): Promise<Result<FlowBricks, StoredFlowFault>> {
  const piece = await loadYoungStarFlow();
  return piece.ok ? succeeded(flowBricks(piece.value)) : piece;
}

// source: tests/unit/kinds/cosmos/jet/outflow.test.ts, the whole piece
export const flowPlan = { id: 'jets', jobs: { bricks: { estimateMs: 1500, keep: 'young-star-flow-1', key: () => 'young-star' } } } satisfies Plan;

export async function flowLaid(): Promise<Result<FlowBricks, StoredFlowFault>> {
  return typeof Worker === 'undefined' ? layFlow() : work().request(flowPlan, 'bricks', {}, 'screen');
}
