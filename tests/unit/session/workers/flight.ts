import { vi } from 'vitest';
import { answer, type CrewCall, type CrewNews } from '../../../../src/engine/run/jobs/crew';
import { GROUND_MAP } from '../../../../src/engine/run/fields/near';
import { galaxyJobs } from '../../../../src/engine/render/web/galaxy-work';
import { webTileJobs } from '../../../../src/engine/simulate/web/work';
import { takeMap, type MapNote } from '../../../../src/makers/worlds/living/ground/relief';
import { groundJobs } from '../../../../src/kinds/planet/land/page/work';
import { planetPlan } from '../../../../src/kinds/planet/requests';
import { thingJobs } from '../../../../src/kinds/thing-jobs';
import { WORLD_KINDS } from '../../../../src/kinds/world';

export function localWorkers() {
  const run = answer([...thingJobs(WORLD_KINDS), galaxyJobs, webTileJobs, { id: planetPlan.id, jobs: groundJobs }]);
  vi.stubGlobal('navigator', { hardwareConcurrency: 1 });
  vi.stubGlobal('Worker', class {
    onmessage!: (result: { data: unknown }) => void;
    terminate() {}
    postMessage(message: CrewCall | CrewNews) {
      if ('topic' in message) {
        if (message.topic === GROUND_MAP) takeMap(message.value as MapNote);
        return;
      }
      queueMicrotask(() => this.onmessage({ data: run(message).reply }));
    }
  });
}
