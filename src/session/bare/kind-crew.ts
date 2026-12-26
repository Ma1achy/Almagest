import '../../makers/alien/ossar-code';
import { supplyWorkers } from '../../engine/work';

/** From here on this thread's one queue (engine/work.ts) has workers that know every kind. */
export const supplyKinds = () => supplyWorkers(() => new Worker(new URL('../../kinds/worker.ts', import.meta.url), { type: 'module' }));
