import { expect, it } from 'vitest';
import type { Frame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene, PLACE_KEPT } from '../../../../../src/engine/render/debug-picture/scene';

const frame = (id: string) => ({ id }) as unknown as Frame;

it('keeps the place of a body while others come before it, go and come back', () => {
  const scene = new FlatScene(), turn = (...ids: string[]) => { scene.clear(); return ids.map(id => scene.space(frame(id))); };
  const [star, world] = turn('A', 'A1');
  expect(turn('A', 'A3', 'A2', 'A1')).toEqual([star, 2, 3, world]);
  expect(turn('A1', 'A2')).toEqual([world, 3]);
  expect(turn('A3', 'A1')).toEqual([2, world]);
});

it('takes what hung on a space off it with the scene, and gives the newest frame of a body', () => {
  const scene = new FlatScene();
  Object.assign(scene.spaces[scene.space(frame('A1'))]!, { light: 1 });
  scene.clear();
  const newest = frame('A1');
  expect(scene.spaces[scene.space(newest)]).toEqual({ frame: newest, cell: [0, 0, 0] });
  expect(scene.spaces[0]!.frame).toBe(newest);
});

it('gives the place of a body that is long gone to another, and that of a cell of the web at once', () => {
  const scene = new FlatScene();
  scene.space(frame('gone')); scene.space(frame('A1')); scene.space(frame('web'), [1, 0, 0]);
  for (let i = 0; i < PLACE_KEPT; i++) { scene.clear(); scene.space(frame('A1')); expect(scene.space(frame('web'), [2 + i, 0, 0])).toBe(2); }
  scene.clear(); scene.space(frame('A1'));
  expect(scene.space(frame('new'))).toBe(0);
  expect(scene.spaces).toHaveLength(2);
});
