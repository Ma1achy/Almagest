import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { expect, it, vi } from 'vitest';
import { universeFrame } from '../../../../src/core/physics/frames/coordinates';
import type { Cell, WorldLevel } from '../../../../src/engine/render/level/world';
import type { HostLevel, WorldAsk } from '../../../../src/engine/render/level/open-world';
import type { Plug } from '../../../../src/session/plug/contract';
import { openPlugs } from '../../../../src/session/plug/worlds';
import { NONE } from '../../../../src/universe/common';
import { makeTestEye, sampleLevels } from '../../engine/render/level/sample';

const eye = makeTestEye(universeFrame(), [0, 0, 0], 0n);
function level(name: string, distanceM: number): WorldLevel<Cell> {
  return {
    here: parent => [{ address: parent.address + '/' + name }],
    size: () => ({ distanceM, radiusM: 1, errorM: 0 }),
    children: () => [],
    flat: () => {},
  };
}

it.each(['ground', 'stars'] as const)('opens attached levels on a resolved %s leaf under the same budget', async parent => {
  const loaded: string[] = [];
  const child = (id: string, under: HostLevel): Plug => ({
    id, ticket: id, name: id, world: { under: [under], open: async () => {
      loaded.push(id);
      return { roots: [id], levels: () => ({ [id]: level(id, 1) }) };
    } },
  });
  const worlds = openPlugs([child('fruit', { level: 'tree' }), child('tree', parent)], { seed: 1, how: NONE }, () => {});
  const picture = (distanceM: number, budget: number) => {
    const ask: WorldAsk = { request: { ...eye, viewChanged: true, debug: { ...DEBUG } }, camera: eye.camera, bodies: null };
    worlds.begin(ask.request);
    const plugged = worlds.levels(ask);
    const levels = { [parent]: level(parent, distanceM), ...plugged.levels };
    worlds.hang(levels);
    const { reading } = sampleLevels({ roots: [parent, ...plugged.roots], levels }, eye, budget);
    expect(reading.faults).toEqual([]);
    return reading.choices.map(c => c.address);
  };
  const at = 'root/' + parent;
  expect(picture(eye.focalPx, 3)).toEqual([at]);
  expect(loaded).toEqual([]);
  expect(picture(1, 3)).toEqual([at]);
  expect(loaded).toEqual(['tree']);
  await vi.waitFor(() => expect(worlds.late).toEqual([]));
  expect(picture(1, 3)).toEqual([at, at + '/tree']);
  await vi.waitFor(() => expect(worlds.late).toEqual([]));
  expect(picture(1, 1)).toEqual([at]);
  expect(picture(1, 2)).toEqual([at, at + '/tree']);
  expect(picture(1, 3).sort()).toEqual([at, at + '/tree', at + '/tree/fruit']);
});
