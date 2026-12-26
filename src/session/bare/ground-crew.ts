import type { BareMessage } from '../../engine/bare-choice';
import { supplyWorkers } from '../../engine/work';
import { drawnMaker } from '../../kinds/planet/land/page-maker';
import { FlatBodies } from './bodies';
import { SIDE } from './ground';
import type { News } from './held-ground';

/** The ground alone, without the kinds of things that stand on it. */
export function groundCrew() {
  supplyWorkers(() => new Worker(new URL('../../kinds/planet/land/worker.ts', import.meta.url), { type: 'module' }));
  return new FlatBodies((pages, map) => self.postMessage({ wake: true, news: pages || map ? { pages, map } satisfies News : undefined } satisfies BareMessage), () => drawnMaker(SIDE));
}
