import { expect, it } from 'vitest';
import { twoSuns, systemFrames } from '../../../../src/engine/simulate/worlds/scene';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import type { Cell, WorldLevel } from '../../../../src/engine/render/level/world';
import { OpenWorlds } from '../../../../src/session/plug/worlds';
import { makeTestEye, sampleLevels } from '../../engine/render/level/sample';

it('asks for the things of a system once beneath its visible ground, leaving all patches drawn', () => {
  const scene = twoSuns(), local = systemFrames(scene), frame = local.solid[0]!.ground;
  const eye = makeTestEye(frame, [0, 0, 0], scene.time);
  const request = { ...eye, debug: { ...DEBUG }, viewChanged: true };
  const drawn: string[] = [];
  const patches = ['one', 'two'].map(address => ({ frame, address }));
  const ground = {
    here: () => patches,
    size: () => ({ radiusM: 1, distanceM: 1, errorM: 0 }),
    children: () => [],
    flat: (cell: Cell) => { drawn.push(cell.address); },
  };
  const worlds = new OpenWorlds({ things: {
    roots: ['things'],
    levels: ({ bodies }) => ({ things: {
      ...ground, here: parent => bodies ? [{ address: parent.address + '/' + bodies.frame.id }] : [],
    } }),
  } });
  const systems = new Map([[scene.frame.id, { scene, frames: eye.frames }]]);
  worlds.begin(request);
  const ask = { request, camera: eye.camera, bodies: null, systems };
  const plugged = worlds.levels(ask);
  expect(plugged.roots).toEqual([]);
  const levels: Record<string, WorldLevel<Cell>> = { ...plugged.levels, ground };
  worlds.hang(levels);
  const { reading } = sampleLevels({ levels, roots: ['ground'] }, eye, 3);
  expect(reading.faults).toEqual([]);
  expect(reading.chosen).toEqual({ ground: 2, things: 1 });
  expect(drawn.sort()).toEqual(['one', 'one/' + scene.frame.id, 'two']);
});
