import { describe, expect, it } from 'vitest';
import { CELLS, STORE, direction, nodeAt, texelM } from '../../../../../src/core/math/geometry/cube';
import { broadOver, listOf, matter, sheet, world, type Matter } from '../../../../../src/makers/land/planet-sites/land/ground/relief';

const radiusM = 5.1e6, dry = world({ seed: 1605, gravity: 6.3, oldestGyr: 3 } as Parameters<typeof world>[0], radiusM);
const wayAt = (level: number, x: number, y: number) => direction(0, nodeAt(level, x), nodeAt(level, y));

describe('what a page of dry ground has from its wide surroundings', () => {
  it.each([6, 11, 16, 20])('gives the soils of each texel at level %i, to a hundredth of a share', level => {
    const i = Math.floor(.61 * 2 ** level), j = Math.floor(.44 * 2 ** level), width = STORE + 2, x0 = i * CELLS - 2, y0 = j * CELLS - 2;
    const ground = sheet(dry, 0, level, x0, y0, width, width, true), broad = broadOver(dry, { face: 0, level, i, j }, -1, STORE)!, soils = listOf(dry).length;
    const own: Matter = { share: new Float64Array(soils), loose: 0, cover: [0, 0, 0, 0] }, passed: Matter = { share: new Float64Array(soils), loose: 0, cover: [0, 0, 0, 0] };
    for (let y = 1; y <= STORE; y += 5) for (let x = 1; x <= STORE; x += 5) {
      matter(dry, wayAt(level, x0 + x, y0 + y), ground, y * width + x, [0, 0, 0], texelM(radiusM, level), own);
      matter(dry, wayAt(level, x0 + x, y0 + y), ground, y * width + x, [0, 0, 0], texelM(radiusM, level), passed, broad(x - 2, y - 2));
      for (const [k, share] of own.share.entries()) expect(Math.abs(passed.share[k]! - share)).toBeLessThan(.01);
    }
  });

  it('gives pages that meet the same values on their common line', () => {
    const level = 15, i = Math.floor(.61 * 2 ** level), j = Math.floor(.44 * 2 ** level), left = broadOver(dry, { face: 0, level, i, j }, -1, STORE)!, right = broadOver(dry, { face: 0, level, i: i + 1, j }, -1, STORE)!;
    for (let y = 0; y <= CELLS; y++) expect([...right(0, y)]).toEqual([...left(CELLS, y)]);
  });

  it('leaves grown, icy and small worlds to their own laws', () => {
    for (const other of [{ living: {} }, { minerals: {} }, { small: {} }]) expect(broadOver({ ...dry, ...other } as unknown as typeof dry, { face: 0, level: 12, i: 0, j: 0 }, -1, STORE)).toBeUndefined();
  });
});
