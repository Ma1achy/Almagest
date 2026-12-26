import { vi } from 'vitest';
import { answer, type CrewCall, type CrewNews } from '../../src/engine/crew';
import { GROUND_MAP } from '../../src/engine/fields/near';
import { placing } from '../../src/engine/place';
import { growing } from '../../src/engine/skeleton';
import type { KINDS } from '../../src/kinds';
import { takeMap, type MapNote } from '../../src/kinds/planet/living/relief';
import { planetJobs } from '../../src/kinds/planet/living/work';

export function localWorkers(kinds: typeof KINDS) {
  /** Answers about what stands on the ground, kept back until `release`. */
  let held: (() => void)[] | undefined;
  const asked = new Set<string>();
  const run = answer([placing(kinds), growing(kinds), planetJobs]);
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
      const key = `${message.job}|${JSON.stringify(message.data)}`;
      if (message.source === 'place') asked.add(key);
      const reply = () => {
        const cache = message.source === 'place' ? placements : patches;
        if (!cache.has(key)) cache.set(key, run(message).reply);
        this.onmessage({ data: { ...cache.get(key)!, id: message.id } });
      };
      if (held && message.source === 'place') held.push(reply); else setImmediate(reply);
    }
  });
  return {
    hold() { held = []; },
    release() { for (const reply of held ?? []) setImmediate(reply); held = undefined; },
    get cells() { return asked.size; },
  };
}
