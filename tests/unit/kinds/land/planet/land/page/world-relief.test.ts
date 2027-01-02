import { expect, it } from 'vitest';
import { FlatScene } from '../../../../../../../src/engine/render/debug-picture/scene';
import { BOUNDS_WORDS, FIELD_SIDE, coverOf, fieldsOf, packCoverShares } from '../../../../../../../src/engine/render/ground/relief';
import { CELLS, STORE, direction, nodeAt, texelM } from '../../../../../../../src/core/math/geometry/cube';
import { groundJobs } from '../../../../../../../src/kinds/land/planet/land/page/work';
import { SIDE } from '../../../../../../../src/kinds/land/planet/land/ground/under';
import { DRY, matter, sheet, world, type Matter } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { steep } from '../../../../../../../src/makers/land/planet-sites/land/ground/tangent';
import { FlatGround } from '../../../../../../../src/session/things/ground';

const land = { seed: 4, gravity: 3.71, oldestGyr: 3.85 }, radiusM = 3_389_500;
const tile = { face: 2, level: 9, i: 150, j: 301 };

it('gives a world made by the seed its heights and soils at every texel', () => {
  const { page } = groundJobs.patch.run({ land, radiusM, ...tile, side: SIDE, relief: true });
  if (!('heightM' in page)) return expect.fail('Keep the mesh of the page');
  const w = world(land, radiusM), texel = texelM(radiusM, tile.level);
  const soil: Matter = { share: new Float64Array(DRY.length), loose: 0, cover: [0, 0, 0, 0] };
  const fields = fieldsOf(page.relief!);
  let rough = 0;
  const middleM = (page.lowM + page.highM) / 2;
  for (let y = 0; y <= CELLS; y += 7) for (let x = 0; x <= CELLS; x += 9) {
    const a = tile.i * CELLS + x, b = tile.j * CELLS + y, k = (y + 1) * STORE + x + 1;
    const near = sheet(w, tile.face, tile.level, a - 1, b - 1, 3, 3);
    expect(page.relief![BOUNDS_WORDS + k]).toBe(Math.fround(near.h[4]! - middleM));
    matter(w, direction(tile.face, nodeAt(tile.level, a), nodeAt(tile.level, b)), near, 4, steep(w, tile.face, tile.level, near, 1, 1), texel, soil);
    const told = coverOf(page.relief!)[k]!, own = packCoverShares(soil.share);
    for (let bits = 0; bits < 4 * DRY.length; bits += 4) expect(Math.abs((told >>> bits & 15) - (own >>> bits & 15)), 'the slow waves are passed on between nodes, which moves a soil by one step at most').toBeLessThanOrEqual(1);
    if (x & 1 || y & 1) continue;
    const kept = fields[y / 2 * FIELD_SIDE + x / 2]!;
    expect((kept & 255) / 255, 'the slope finer than a texel is kept').toBeCloseTo(Math.sqrt(near.lost[4]!), 2);
    expect((kept >>> 16 & 255) / 255).toBeCloseTo(soil.cover[3], 2);
    rough = Math.max(rough, near.lost[4]!);
  }
  expect(rough).toBeGreaterThan(0);
});

it('asks for those texels on every world with ground, and says how many pages in view lack them', () => {
  let fine = 0;
  const ground = new FlatGround(land, radiusM, () => {}, {
    stop() {},
    ask(job, done) {
      // as if the texels never came
      if (job.relief) fine++;
      else done(groundJobs.patch.run({ ...job, side: SIDE }).page, 0);
    },
  });
  const out = new FlatScene();
  for (let frame = 0; frame < 6; frame++) {
    out.clear();
    ground.draw(out, 0, { eye: [3 * radiusM / 1000, 0, 0], axes: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], widthPx: 120, heightPx: 90, focalPx: 100 });
    ground.end();
  }
  expect(fine).toBeGreaterThan(0);
  expect(ground.late).toBeGreaterThan(0);
  ground.close();
});
