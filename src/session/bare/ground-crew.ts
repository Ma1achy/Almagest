import type { BareMessage } from '../../engine/bare-choice';
import { supplyWorkers } from '../../engine/work';
import { pageMaker } from '../../kinds/planet/land/page-maker';
import { FlatBodies } from './bodies';
import type { News } from './held-ground';

/** The ground alone, without the kinds of things that stand on it. */
export function groundCrew() {
  supplyWorkers(() => new Worker(new URL('../../kinds/planet/land/worker.ts', import.meta.url), { type: 'module' }));
  return new FlatBodies((page, map) => self.postMessage({ wake: true, news: page || map ? { page, map } satisfies News : undefined } satisfies BareMessage), () => pageMaker());
}
