import { STAR_TOPIC, STELLAR_REFERENCES } from '../../search/distance/notes';
import { supplyWorkers } from '../../engine/run/jobs/supply';
import type { CrewOwner } from '../../engine/run/jobs/crew';
import type { Jobs } from '../../engine/run/jobs/queue';

let parts: typeof import('../deep-field/globe') | undefined;
const tellWorld: Jobs['tellWorld'] = world => parts ? parts.tellWorld(world)
  : import('../deep-field/globe').then(module => (parts = module).tellWorld(world));

export function installJobPort(owner: CrewOwner): void {
  supplyWorkers(() => new Worker(new URL('./crew.worker.ts', import.meta.url), { type: 'module' }),
    new Map([[STAR_TOPIC, STELLAR_REFERENCES]]), owner, tellWorld);
}
