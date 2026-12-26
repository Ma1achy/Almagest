import { vi } from 'vitest';
import { answer, type CrewCall } from '../../src/engine/crew';
import { placing } from '../../src/engine/place';
import type { KINDS } from '../../src/kinds';
import { samplePatch } from '../../src/kinds/planet/land/patch';
import { world } from '../../src/kinds/planet/land/relief';
import type { PageJob } from '../../src/kinds/planet/land/worker';

export function localWorkers(kinds: typeof KINDS) {
  let started!: () => void;
  const placingStarted = new Promise<void>(resolve => { started = resolve; });
  const place = answer([placing(kinds)]);
  const placements = new Map<string, ReturnType<typeof place>['reply']>();
  const patches = new Map<string, ReturnType<typeof samplePatch>>();
  const worlds = new Map<string, ReturnType<typeof world>>();
  vi.stubGlobal('Worker', class {
    onmessage!: (result: { data: unknown }) => void;
    terminate() {}
    postMessage(message: CrewCall | { id: number; job: PageJob; side: number }) {
      if (!('id' in message)) return;
      if ('source' in message) started();
      setImmediate(() => {
        if ('source' in message) {
          const key = JSON.stringify(message.data);
          if (!placements.has(key)) placements.set(key, place(message).reply);
          return this.onmessage({ data: { ...placements.get(key), id: message.id } });
        }
        const { id, job, side } = message, key = JSON.stringify(job);
        if (!patches.has(key)) {
          const name = JSON.stringify([job.land, job.radiusM]);
          if (!worlds.has(name)) worlds.set(name, world(job.land, job.radiusM));
          patches.set(key, samplePatch(worlds.get(name)!, job, side));
        }
        this.onmessage({ data: { id, page: patches.get(key), ms: 0 } });
      });
    }
  });
  return { placingStarted, get cells() { return placements.size; } };
}
