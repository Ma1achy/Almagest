import { succeeded } from '../../../../../core/result';
import { globeLight } from '../globe/rows';
import { columnsSoon } from '../look';
import { giantPlan, layMap, layPiece, type ColumnLight, type NamedPiece } from './work';

const plans = giantPlan.jobs;
export const giantJobs = { id: giantPlan.id, jobs: {
  map: { ...plans.map, run: layMap },
  light: { ...plans.light, run: async ({ name, channels }: ColumnLight) => {
    const read = await columnsSoon();
    return read.ok ? succeeded(globeLight(name, read.value, channels)) : read;
  } },
  piece: { ...plans.piece, run: (j: NamedPiece) => layPiece(j.file) },
} };
