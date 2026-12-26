import { giantPlan, layMap, layPiece, layRings, ringSteps, type NamedPiece } from './work';

const plans = giantPlan.jobs;
export const giantJobs = { id: giantPlan.id, jobs: {
  rings: { ...plans.rings, run: layRings, steps: ringSteps },
  map: { ...plans.map, run: layMap },
  piece: { ...plans.piece, run: (j: NamedPiece) => layPiece(j.file) },
} };
