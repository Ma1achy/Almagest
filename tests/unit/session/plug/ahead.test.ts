import { expect, it, vi } from 'vitest';
import type { OpenWorld, WorldHost } from '../../../../src/engine/render/level/open-world';
import type { Plug } from '../../../../src/session/plug/contract';
import { OpenWorlds } from '../../../../src/session/plug/worlds';

it('loads the kinds of bodies of a star system before one is seen, one after another, and no others', async () => {
  const order: string[] = [], world: OpenWorld = { roots: [], levels: () => ({}) };
  const plug = (id: string, under: readonly string[], when?: object) => ({ id, name: id, world: { under, when, open: async () => { order.push(id); await Promise.resolve(); return world; } } }) as unknown as Plug;
  const worlds = new OpenWorlds({}, { plugs: [plug('giant', ['systems']), plug('tree', ['ground']), plug('ring', ['systems']), plug('asked for', ['systems'], {})], universe: { seed: 1 } as never, host: () => ({ wake: vi.fn() }) as unknown as WorldHost });
  await worlds.ahead('systems');
  expect(order).toEqual(['giant', 'ring']);
});
