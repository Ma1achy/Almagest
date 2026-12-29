import { vi } from 'vitest';
import { answer, type CrewCall, type CrewNews } from '../../src/engine/crew';
import { GROUND_MAP } from '../../src/engine/fields/near';
import { placing } from '../../src/engine/place';
import type { KINDS } from '../../src/kinds';
import { takeMap, type MapNote } from '../../src/kinds/planet/living/relief';
import { planetJobs } from '../../src/kinds/planet/living/work';

export function localWorkers(kinds: typeof KINDS) {
  let started!: () => void;
  const placingStarted = new Promise<void>(resolve => { started = resolve; });
  const run = answer([placing(kinds), planetJobs]);
  const placements = new Map<string, ReturnType<typeof run>['reply']>();
  const patches = new Map<string, ReturnType<typeof run>['reply']>();
  vi.stubGlobal('Worker', class {
    onmessage!: (result: { data: unknown }) => void;
    terminate() {}
    postMessage(message: CrewCall | CrewNews) {
      if ('topic' in message) {
        if (message.topic === GROUND_MAP) takeMap(message.value as MapNote);
        return;
      }
      if (message.source === 'place') started();
      setImmediate(() => {
        const cache = message.source === 'place' ? placements : patches;
        const key = `${message.job}|${JSON.stringify(message.data)}`;
        if (!cache.has(key)) cache.set(key, run(message).reply);
        this.onmessage({ data: { ...cache.get(key)!, id: message.id } });
      });
    }
  });
  return { placingStarted, get cells() { return placements.size; } };
}
