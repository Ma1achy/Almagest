import { giantPlan, layMap, layPiece, type NamedPiece } from './work';

const plans = giantPlan.jobs;
export const giantJobs = { id: giantPlan.id, jobs: {
  map: { ...plans.map, run: layMap },
  piece: { ...plans.piece, run: (j: NamedPiece) => layPiece(j.file) },
} };
