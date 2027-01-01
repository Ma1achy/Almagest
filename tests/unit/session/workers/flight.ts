import { interstellarJobs } from '../../../../src/engine/render/volume/scene/jobs';
import { slices } from '../../../../src/engine/run/memory/slices';
import { catalogueWork } from '../../../../src/session/workers/catalogue-work';
import { webBandWork } from '../../../../src/engine/render/web/band-work';
import { clusterWork } from '../../../../src/kinds/cosmos/primordial/web/cluster-work';
import { vi } from 'vitest';
import { READY, sharedInput, type CrewCall, type CrewNews, type CrewStep, type CrewReply } from '../../../../src/engine/run/jobs/crew';
import { GROUND_MAP } from '../../../../src/engine/run/fields/near';
import { galaxyJobs } from '../../../../src/engine/render/web/galaxy-work';
import { webCatalogue, webTileJobs } from '../../../../src/engine/simulate/web/work';
import { searchCatalogueHere } from '../../../../src/universe/catalogue/here';
import { takeMap, type MapNote } from '../../../../src/makers/land/planet-sites/living/ground/relief';
import { groundJobs } from '../../../../src/kinds/land/planet/land/page/work';
import { planetPlan } from '../../../../src/kinds/land/planet/requests';
import { thingJobs } from '../../../../src/kinds/shared/registry/thing-jobs';
import { WORLD_KINDS } from '../../../../src/kinds/shared/registry/world';

export function localWorkers(use?: (call: CrewCall) => Promise<CrewReply | undefined> | undefined, finished?: (call: CrewCall) => void, hardwareConcurrency = 1,
  observe?: (worker: object, message: CrewCall | CrewNews | CrewStep) => void) {
  searchCatalogueHere(webCatalogue);
  const calls = new Map<number, CrewCall>();
  const run = slices([interstellarJobs, ...thingJobs(WORLD_KINDS), galaxyJobs, webTileJobs, catalogueWork, webBandWork, clusterWork, { id: planetPlan.id, jobs: groundJobs },
    { id: 'code of the makers', jobs: { load: { estimateMs: 0, run: () => ({ systems: [] }) } } }]);
  vi.stubGlobal('navigator', { hardwareConcurrency });
  vi.stubGlobal('Worker', class {
    private readonly accept = sharedInput();
    onmessage: ((result: { data: unknown }) => void) | null = null;
    constructor() { queueMicrotask(() => this.onmessage?.({ data: READY })); }
    terminate() {}
    postMessage(message: CrewCall | CrewNews | CrewStep) {
      observe?.(this, message);
      if ('job' in message) this.accept(message);
      if ('topic' in message) {
        if (message.topic === GROUND_MAP) takeMap(message.value as MapNote);
        return;
      }
      queueMicrotask(async () => {
        const reply = 'job' in message && await use?.(message);
        if (reply) { this.onmessage?.({ data: reply }); return; }
        if ('job' in message) calls.set(message.id, message);
        const found = await run(message);
        if (found && 'made' in found.reply) {
          finished?.(calls.get(message.id)!);
          calls.delete(message.id);
        }
        if (found) this.onmessage?.({ data: found.reply });
      });
    }
  });
}
