import { expect, it } from 'vitest';
import { Mesh, Scene, UNIT, type Vector3 } from '../../../../../src/makers/life/alien/living-ground/kit';
import { glow, heat, WARM } from '../../../../../src/makers/life/alien/town-plans/bands';
import { back, mark } from '../../../../../src/makers/life/alien/machines/thing';

it('gives a living-ground material its thermal emission', () => {
  const scene = new Scene();
  const clay = scene.material('latch:clay', () => ({ kind: 4, refl: [1, 1, 1] }));
  const view = heat({ scene, view: {} }, 'latch');
  const emission = glow(WARM.latch!.clay!);
  expect(view.scene.mat[clay]?.emit).toEqual([emission, emission, emission]);
});

it('rewinds a film to its standing objects and lights before placing the next frame', () => {
  const scene = new Scene();
  const ground = scene.single(new Mesh());
  scene.put(ground, UNIT);
  const saved = mark(scene);
  scene.put(scene.single(new Mesh()), UNIT, [1, 0, 0]);
  scene.lamps.push({ p: [0, 0, 1], r: 1, i: [1, 1, 1] });
  back(scene, saved);
  expect(scene.mesh).toHaveLength(1);
  expect(scene.obj).toHaveLength(1);
  expect(scene.lamps).toHaveLength(0);
  scene.put(ground, UNIT, [0, 1, 0]);
  const colours: Vector3[] = [];
  scene.copies((_object, _transform, colour) => colours.push(colour));
  expect(colours).toEqual([[1, 1, 1], [0, 1, 0]]);
});
