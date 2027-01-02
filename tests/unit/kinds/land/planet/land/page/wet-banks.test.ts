import { expect, it } from 'vitest';
import { sub, unit } from '../../../../../../../src/core/math/vec';
import { faceOf } from '../../../../../../../src/core/math/geometry/cube';
import { fieldsOf } from '../../../../../../../src/engine/render/ground/relief';
import type { Patch } from '../../../../../../../src/kinds/land/planet/land/ground/patch';
import { pageOf } from '../../../../../../../src/kinds/land/planet/land/page/work';
import { LAND_VIEWS, landScene } from '../../../../../../../src/kinds/land/planet/land/views';

const wetOf = (id: string, level: number) => {
  const scene = landScene(LAND_VIEWS.find(v => v.id.endsWith(id))!), body = scene.spheres.find(s => s.land)!;
  const spot = faceOf(unit(sub(scene.look!.eye, body.position)));
  const place = (x: number) => Math.floor((x + 1) / 2 * 2 ** level);
  const { page } = pageOf({ land: body.land!, radiusM: body.radiusM, side: 4, relief: true, face: spot.face, level, i: place(spot.u), j: place(spot.v) });
  return Array.from(fieldsOf((page as Patch).relief!), word => (word >>> 8 & 255) / 255);
};

it('keeps the film of water that runs off a hot spring, and none on dry sand', () => {
  const film = wetOf('spring-pool', 20);
  expect(Math.max(...film)).toBeGreaterThan(0.8);
  expect(new Set(film).size).toBeGreaterThan(20);
  expect(Math.max(...wetOf('tidal-flat', 14))).toBeGreaterThan(0.5);
  expect(Math.max(...wetOf('star-dunes', 14))).toBeLessThan(0.05);
}, 60000);
