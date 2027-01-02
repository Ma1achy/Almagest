import { STAR_TOPIC, STELLAR_REFERENCES } from '../../search/distance/notes';
import { supplyWorkers } from '../../engine/run/jobs/supply';

export function installJobPort(): void {
  supplyWorkers(() => new Worker(new URL('./crew.worker.ts', import.meta.url), { type: 'module' }),
    new Map([[STAR_TOPIC, STELLAR_REFERENCES]]));
}
