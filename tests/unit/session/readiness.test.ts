import { expect, it } from 'vitest';
import { universeFrame } from '../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../src/engine/render/debug-picture/scene';
import type { WorldAsk } from '../../../src/engine/render/level/open-world';
import type { Cell, Eye, Standing } from '../../../src/engine/render/level/world';
import { READY_VIEW, readyWorld } from '../../../src/session/worlds/readiness';

it('marks what is ready, coarse or missing where it stands, only while its view is chosen', () => {
  const world = readyWorld(), frame = universeFrame(), at = { frame, cell: [0, 0, 0], offset: [0, 0, 9] } as const;
  const ask = (system?: string) => ({ request: { debug: { system } } }) as unknown as WorldAsk;
  expect(world.levels(ask())).toEqual({});
  const level = world.levels(ask(READY_VIEW))[READY_VIEW]!, eye = { at } as unknown as Eye;
  const cell = (is: Standing): Cell => ({ address: is, standing: () => ({ is, frame, position: [0, 0, 0] }) });
  const out = new FlatScene(), colours = (['ready', 'coarse', 'missing'] as const).map(is => {
    const [mark] = level.here(cell(is), eye), before = out.marks.count;
    expect(level.size(mark!, eye).distanceM).toBeGreaterThan(0);
    level.flat(mark!, eye, out, 0, 0);
    expect(out.marks.count).toBe(before + 1);
    return out.marks.words.slice(before * out.marks.stride, (before + 1) * out.marks.stride).join();
  });
  expect(new Set(colours).size).toBe(3);
  expect([...level.here({ address: 'plain' }, eye)]).toEqual([]);
});
