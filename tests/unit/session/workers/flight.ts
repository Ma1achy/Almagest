import { slices } from '../../../../src/engine/run/memory/slices';
import { catalogueWork } from '../../../../src/session/workers/catalogue-work';
import { webBandWork } from '../../../../src/engine/render/web/band-work';
import { clusterWork } from '../../../../src/kinds/cosmos/primordial/web/cluster-work';
import { vi } from 'vitest';
import { READY, type CrewCall, type CrewNews, type CrewStep, type CrewReply } from '../../../../src/engine/run/jobs/crew';
import { GROUND_MAP } from '../../../../src/engine/run/fields/near';
import { galaxyJobs } from '../../../../src/engine/render/web/galaxy-work';
import { webTileJobs } from '../../../../src/engine/simulate/web/work';
import { takeMap, type MapNote } from '../../../../src/makers/land/planet-sites/living/ground/relief';
import { groundJobs } from '../../../../src/kinds/land/planet/land/page/work';
import { planetPlan } from '../../../../src/kinds/land/planet/requests';
import { thingJobs } from '../../../../src/kinds/shared/registry/thing-jobs';
import { WORLD_KINDS } from '../../../../src/kinds/shared/registry/world';

export function localWorkers(use?: (call: CrewCall) => Promise<CrewReply | undefined> | undefined) {
  const run = slices([...thingJobs(WORLD_KINDS), galaxyJobs, webTileJobs, catalogueWork, webBandWork, clusterWork, { id: planetPlan.id, jobs: groundJobs }]);
  vi.stubGlobal('navigator', { hardwareConcurrency: 1 });
  vi.stubGlobal('Worker', class {
    onmessage!: (result: { data: unknown }) => void;
    constructor() { queueMicrotask(() => this.onmessage({ data: READY })); }
    terminate() {}
    postMessage(message: CrewCall | CrewNews | CrewStep) {
      if ('topic' in message) {
        if (message.topic === GROUND_MAP) takeMap(message.value as MapNote);
        return;
      }
      queueMicrotask(async () => {
        const reply = 'job' in message && await use?.(message);
        if (reply) { this.onmessage({ data: reply }); return; }
        const found = await run(message);
        if (found) this.onmessage({ data: found.reply });
      });
    }
  });
}
