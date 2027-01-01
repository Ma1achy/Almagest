import { expect, it } from 'vitest';
import { mockGpuDevice } from '../../helpers/gpu';
import { valueOf } from '../../names/value';
import { INSTANCE_WORDS } from '../../../../src/engine/render/crowds/types';
import { ThingStore } from '../../../../src/engine/render/things/store.gpu';
import { standingIn } from './standing-in';

// source: OURS, 2.4 pixels when this was written; it was 8 with three quarters of the room
const MOST_PX = 3;

it('draws every piece of made-moon and all its rocks in the room that the chip has', async () => {
  const { things, drawn, settle, jobs } = standingIn('made-moon', 960, 600);
  await settle();
  expect(things.solids.numbers.dropped).toBe(0);
  expect(things.solids.numbers.errorPx).toBeLessThan(MOST_PX);
  const store = valueOf(ThingStore.open(mockGpuDevice().device));
  let frame = 0;
  do expect(store.update(drawn, () => 0, ++frame)).toBeUndefined(); while (store.waiting);
  expect(store.without).toEqual([]);
  const made = drawn.programs.findIndex(({ id }) => id === 'made-thing'), { archetypes } = store.forms(drawn), nothing: string[] = [], pieces = new Set<number>();
  let placed = 0;
  for (const { key, placed: rows } of drawn.items.values()) {
    const words = new Uint32Array(rows.buffer);
    for (let at = 0; at < rows.length; at += INSTANCE_WORDS) {
      const form = words[at + 16]!;
      if (drawn.forms[form]?.program !== made) continue;
      pieces.add(form); placed++;
      if (!drawn.forms[form]!.levels.some(({ mesh }, i) => mesh && archetypes[form]!.lods[i]!.indexCount > 0)) nothing.push(key);
    }
  }
  expect(nothing).toEqual([]);
  // source: 273 before the lander was made to its measurements, which gave it five pieces more
  expect(pieces.size).toBe(278);
  expect(placed).toBeGreaterThan(2600);
  store.destroy(); jobs.stop();
}, 120_000);
