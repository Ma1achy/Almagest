import { STAR_TOPIC, STELLAR_REFERENCES } from '../../search/distance/notes';
import { supplyWorkers } from '../../engine/run/jobs/supply';
import type { CrewOwner } from '../../engine/run/jobs/crew';
import type { Jobs } from '../../engine/run/jobs/queue';

let parts: typeof import('../deep-field/globe') | undefined;
const tellWorld: Jobs['tellWorld'] = world => parts ? parts.tellWorld(world)
  : import('../deep-field/globe').then(module => (parts = module).tellWorld(world));

export const openingRecords = async () => (await import('../../generated/opening.gen.json')).default;
export function installJobPort(owner: CrewOwner): void {
  supplyWorkers(() => new Worker(new URL('./crew.worker.ts', import.meta.url), { type: 'module' }),
    new Map([[STAR_TOPIC, STELLAR_REFERENCES]]), owner, tellWorld,
    // source: an arrival at the Moon on the chip (2 January 2027), the page made the lands of eight known worlds anew in a hand of its own
    owner === 'page' ? openingRecords : undefined);
}
