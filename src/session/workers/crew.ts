export { NearbySystems } from '../worlds/nearby';
import { supplyWorkers, work } from '../../engine/run/jobs/index';
import { drawnMaker } from '../../kinds/land/planet/land/page/maker';
import { FlatBodies } from '../bodies';
import { SIDE } from '../things/ground';
import type { News } from '../things/held-ground';

export function pageCrew(wake: (news?: News) => void) {
  supplyWorkers(() => new Worker(new URL('../workers/crew.worker.ts', import.meta.url), { type: 'module' }));
  return { jobs: work(), ground: new FlatBodies((pages, map) => { wake(pages || map ? { pages, map } : undefined); }, () => drawnMaker(SIDE)) };
}
