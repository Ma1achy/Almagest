import { supplyWorkers } from '../../engine/run/jobs';

export function installJobPort(): void {
  supplyWorkers(() => new Worker(new URL('./crew.worker.ts', import.meta.url), { type: 'module' }));
}
