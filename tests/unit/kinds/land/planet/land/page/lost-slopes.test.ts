import { expect, it } from 'vitest';
import { sub, unit } from '../../../../../../../src/core/math/vec';
import { CELLS, STORE, faceOf, texelM } from '../../../../../../../src/core/math/geometry/cube';
import { BOUNDS_WORDS, FIELD_SIDE, RELIEF_WORDS } from '../../../../../../../src/engine/render/ground/relief';
import { LAND_VIEWS, landScene } from '../../../../../../../src/kinds/land/planet/land/views';
import type { Patch } from '../../../../../../../src/kinds/land/planet/land/ground/patch';
import { pageOf } from '../../../../../../../src/kinds/land/planet/land/page/work';

const scene = landScene(LAND_VIEWS.find(v => v.id.endsWith('w-europa-ridges'))!), body = scene.spheres.find(s => s.land)!;
const R = body.radiusM, spot = faceOf(unit(sub(scene.look!.eye, body.position))), LEVEL = 10;
const tile = (level: number, along = 0) => ({ face: spot.face, level, i: Math.floor((spot.u + 1) / 2 * 2 ** level) + along, j: Math.floor((spot.v + 1) / 2 * 2 ** level) });
const reliefOf = (at: ReturnType<typeof tile>) => (pageOf({ land: body.land!, radiusM: R, side: 4, relief: true, ...at }).page as Patch).relief!;
const slopes = (relief: Float32Array) => {
  const fields = new Uint32Array(relief.buffer, relief.byteOffset + 4 * (BOUNDS_WORDS + 2 * STORE * STORE), FIELD_SIDE ** 2);
  return Array.from(fields, word => (word & 255) / 255);
};
const variance = (relief: Float32Array, texel: number, step: number) => {
  let sum = 0, count = 0;
  const h = (x: number, y: number) => relief[BOUNDS_WORDS + (y + 1) * STORE + x + 1]!;
  for (let y = 0; y + step <= CELLS; y += step) for (let x = 0; x + step <= CELLS; x += step, count++)
    sum += ((h(x + step, y) - h(x, y)) ** 2 + (h(x, y + step) - h(x, y)) ** 2) / (step * texel) ** 2;
  return sum / count;
};

it('tells on a coarse page of a design how steep the ground under its texels is', () => {
  let told = 0, true_ = 0;
  for (let k = 0; k < 4; k++) {
    const at = tile(LEVEL, k - 2);
    told += slopes(reliefOf(at)).reduce((sum, x) => sum + x * x / FIELD_SIDE ** 2, 0) / 4;
    for (const [a, b] of [[3, 3], [12, 3], [3, 12], [12, 12]] as const) {
      const fine = { face: at.face, level: LEVEL + 4, i: 16 * at.i + a, j: 16 * at.j + b }, texel = texelM(R, LEVEL + 4), relief = reliefOf(fine);
      true_ += Math.max(0, variance(relief, texel, 1) - variance(relief, texel, 16)) / 16;
    }
  }
  expect(true_).toBeGreaterThan(.004);
  expect(Math.sqrt(told / true_)).toBeGreaterThan(.7);
  expect(Math.sqrt(told / true_)).toBeLessThan(1.4);
}, 60000);

it('tells the same along the edge that two pages share', () => {
  const left = slopes(reliefOf(tile(LEVEL))), right = slopes(reliefOf(tile(LEVEL, 1)));
  expect(left).toHaveLength(FIELD_SIDE ** 2);
  expect(RELIEF_WORDS).toBeGreaterThan(BOUNDS_WORDS + 2 * STORE * STORE + FIELD_SIDE ** 2);
  for (let y = 0; y < FIELD_SIDE; y++) expect(left[y * FIELD_SIDE + FIELD_SIDE - 1]).toBeCloseTo(right[y * FIELD_SIDE]!, 2);
}, 60000);
