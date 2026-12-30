import { expect, it } from 'vitest';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { groundPlaces } from '../../../../../src/engine/render/things/grounds';

it('finds daylight for each body when ground cells and solid origins occupy different camera rows', () => {
  const scene = new FlatScene(), a = universeFrame('first'), b = universeFrame('second');
  scene.space(a);
  scene.space(b);
  const first = scene.space(a, [1, 0, 0]), second = scene.space(b, [0, 3, 0]);
  const address = '10/273/448/247/0>11/0/0/0/39>A1', other = address + 'a';
  scene.triangle(second, [0, 0, 0], [1, 0, 0], [0, 1, 0], 0);
  const faults: string[] = [];
  const places = groundPlaces(scene, {
    soil: { other: true, batches: [{ address, frame: first, names: [], ranges: [], firstPage: 0, pages: 1, vertices: 3 }] },
    made: [{ level: 'ground', address: other + '>ground 0/1/0/0', ends: [3] }],
  }, why => faults.push(why));
  expect(faults).toEqual([]);
  expect([...places]).toEqual([[a.id, address], [b.id, other]]);
});
