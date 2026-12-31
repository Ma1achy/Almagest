import { expect, it } from 'vitest';
import { EAST, NORTH } from '../../../../../../src/makers/land/terrain/landforms/scene';
import { landKind } from '../../../../../../src/makers/land/terrain/patterns/place';
import views from '../../../../../../src/makers/land/terrain/views/kinds.json';

const along = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

it.each(['kind-column-coast', 'kind-chalk-coast', 'kind-terraces-close', 'rock-lake-still', 'kind-sea-breeze'])('%s has its eye as high over the bed, or the open sea, as the original', id => {
  const { eye } = views.find(view => view.id === id)!, { land: { cam }, R, c0, height, bed = height } = landKind(id);
  const x = along(eye, EAST), y = along(eye, NORTH), stands = (cam.over === 'water' ? height : bed)(x, y, Math.max(c0, .02));
  expect(Math.hypot(...eye) - R - stands).toBeCloseTo(cam.up, 1);
});
