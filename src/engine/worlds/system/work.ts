import type { Spec, StarSystem } from '../../../universe/systems/record';
import { existingWork } from '../../jobs/index';
import { makeSystem } from '../../../universe/systems/make';

export const systemJobs = { id: 'star-system', jobs: {
  record: { estimateMs: 4, remember: true, run: makeSystem },
} };

export function systemOf(spec: Spec): StarSystem {
  return existingWork()?.peek<StarSystem>(systemJobs, 'record', spec) ?? makeSystem(spec);
}
