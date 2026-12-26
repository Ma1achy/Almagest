import type { BareMessage } from '../../engine/bare-choice';
import { workerCrew } from '../../engine/crew';
import { Jobs } from '../../engine/jobs';
import { PageCrew } from '../../kinds/planet/land/page-crew';
import { FlatBodies } from './bodies';
import type { News } from './held-ground';

/** The ground alone, without the kinds of things that stand on it. */
export function groundCrew() {
  const crew = new PageCrew(new Jobs(workerCrew(() => new Worker(new URL('../../kinds/planet/land/worker.ts', import.meta.url), { type: 'module' }))));
  const ground = new FlatBodies((page, map) => self.postMessage({ wake: true, news: page || map ? { page, map } satisfies News : undefined } satisfies BareMessage), () => crew.maker());
  return { ground, crew };
}
