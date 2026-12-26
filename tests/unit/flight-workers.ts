import { vi } from 'vitest';
import { answer, type CrewCall, type CrewNews } from '../../src/engine/crew';
import { GROUND_MAP } from '../../src/engine/fields/near';
import { galaxyJobs } from '../../src/engine/galaxy-work';
import { placing } from '../../src/engine/place';
import { webTileJobs } from '../../src/engine/web-work';
import { growing } from '../../src/engine/skeleton';
import type { KINDS } from '../../src/kinds';
import { takeMap, type MapNote } from '../../src/kinds/planet/living/relief';
import { planetJobs } from '../../src/kinds/planet/living/work';

export function localWorkers(kinds: typeof KINDS) {
  let started!: () => void;
  const placingStarted = new Promise<void>(resolve => { started = resolve; });
  const run = answer([placing(kinds), growing(kinds), galaxyJobs, webTileJobs, planetJobs]);
  const placements = new Map<string, ReturnType<typeof run>['reply']>();
  const patches = new Map<string, ReturnType<typeof run>['reply']>();
  // One maker: all of them would share this thread, and each wait for the others' work.
  vi.stubGlobal('navigator', { hardwareConcurrency: 1 });
  vi.stubGlobal('Worker', class {
    onmessage!: (result: { data: unknown }) => void;
    terminate() {}
    postMessage(message: CrewCall | CrewNews) {
      if ('topic' in message) {
        if (message.topic === GROUND_MAP) takeMap(message.value as MapNote);
        return;
      }
      if (message.source === 'place') started();
      // Before any clock can say that no answer came: the work is done on the thread that waits.
      queueMicrotask(() => {
        const cache = message.source === 'place' ? placements : patches;
        const key = `${message.job}|${JSON.stringify(message.data)}`;
        if (!cache.has(key)) cache.set(key, run(message).reply);
        this.onmessage({ data: { ...cache.get(key)!, id: message.id } });
      });
    }
  });
  return { placingStarted, get cells() { return placements.size; } };
}
