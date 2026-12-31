import { expect, it } from 'vitest';
import { coverOf, isPainted, mixRelief, packPaint, soilsPresent } from '../../../../../../../src/engine/render/ground/relief';
import { groundJobs } from '../../../../../../../src/kinds/land/planet/land/page/work';
import { SIDE } from '../../../../../../../src/kinds/land/planet/land/ground/under';
import { world } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { groundPainting } from '../../../../../../../src/makers/land/planet-sites/made/heights';
import { CELLS, STORE, faceOf } from '../../../../../../../src/core/math/geometry/cube';
import { PLACE } from '../../../../../../../src/makers/land/terrain/landforms/scene';

const radiusM = 6371e3, level = 15, half = 2 ** (level - 1);
it.each(['kind-star-dunes', 'rock-granite', 'crag-granite'])('gives each texel of %s what its maker says it sends back', site => {
  const land = { made: { site, radiusM, gravity: 9.81 }, seed: 1, gravity: 9.81, oldestGyr: 1 };
  const { face, u, v } = faceOf(PLACE);
  const tile = { face, level, i: Math.floor((u + 1) * half), j: Math.floor((v + 1) * half) };
  const job = { land, radiusM, ...tile, side: SIDE, relief: true } as const;
  const { page } = groundJobs.patch.run(job);
  if (!('heightM' in page)) return expect.fail('Keep the mesh of the page');
  const relief = page.relief!, cover = coverOf(relief);
  expect(isPainted(relief)).toBe(true);
  expect(soilsPresent(relief) & 255, 'no soil stands in for the colour').toBe(0);
  const row = groundPainting(world(land, radiusM).made!, face, level, tile.i * CELLS - 2, tile.j * CELLS - 2, STORE + 2, 14)!;
  for (let x = 1; x <= STORE; x++) {
    const at = 5 * (STORE + 2) + x;
    expect(cover[4 * STORE + x - 1]).toBe(packPaint(row.sent.subarray(3 * at, 3 * at + 3), row.matte?.[at] ?? 1));
  }
  expect(new Set(cover).size).toBeGreaterThan(1);
  expect(coverOf(mixRelief(relief, relief, 0.5))).toEqual(cover);
});
