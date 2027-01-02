import { succeeded, type Result } from '../../../../core/result';
import { work } from '../../../../engine/run/jobs/index';
import type { Plan } from '../../../../engine/run/jobs/queue';
import { loadStoredFlow, type StoredFlowFault, type StoredFlowName } from '../../../../makers/cosmos/jets/stored-flow';
import { flowBricks, type FlowBricks } from './bricks';

export async function layFlow({ name }: { readonly name: StoredFlowName }): Promise<Result<FlowBricks, StoredFlowFault>> {
  const piece = await loadStoredFlow(name);
  return piece.ok ? succeeded(flowBricks(piece.value)) : piece;
}

// source: tests/unit/kinds/cosmos/jet/outflow.test.ts, the whole piece
export const flowPlan = { id: 'jets', jobs: { bricks: { estimateMs: 1500, keep: 'young-star-flow-2', key: ({ name }: { readonly name: StoredFlowName }) => name } } } satisfies Plan;

export async function flowLaid(name: StoredFlowName): Promise<Result<FlowBricks, StoredFlowFault>> {
  return typeof Worker === 'undefined' ? layFlow({ name }) : work().request(flowPlan, 'bricks', { name }, 'screen');
}
