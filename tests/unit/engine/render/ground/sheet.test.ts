import { expect, it } from 'vitest';
import { STORE, texelM } from '../../../../../src/core/math/geometry/cube';
import { coverOf, heightsOf } from '../../../../../src/engine/render/ground/relief';
import { placeWords, pointWords, sheetHolds, sheetLaw, SHEET_GROUP, SHEET_POINTS } from '../../../../../src/engine/render/ground/sheet';
import { sheetCode, sheetText } from '../../../../../src/engine/render/ground/sheet-code';
import { pageOf, type PageJob } from '../../../../../src/kinds/land/planet/land/page/work';
import type { Patch } from '../../../../../src/kinds/land/planet/land/ground/patch';
import { SIDE } from '../../../../../src/kinds/land/planet/land/ground/under';
import { PLACE } from '../../../../../src/makers/land/terrain/landforms/scene';
import type { Vector3 } from '../../../../../src/core/math/vec';
import { tileForDirection } from '../../../../../src/universe/address/tile-spot';
import { valueOf } from '../../../names/value';
import { able, drawNative } from '../../../helpers/native';

const radiusM = 6371e3, across = 192;
const own = (code: string) => code.replace(`@workgroup_size(${SHEET_GROUP})`, '@workgroup_size(1)')
  .replace('if (id.x >= place.count) { return; }', '').replace('let n = place.first + id.x;', `let n = id.y * ${across}u + id.x;\n  if (n >= place.count) { return; }`);

it.runIf(able).each([['kind-terraces-white', 12], ['kind-terraces-white', 18], ['kind-terraces-close', 22], ['kind-star-dunes', 17], ['kind-m-granite-high', 22]] as const)(
  'lays on %s at level %i the sheet of the chip as its maker does', async (site, level) => {
    const at = tileForDirection([...PLACE].map(x => x * radiusM / 1000) as Vector3, radiusM, texelM(radiusM, level)), code = sheetCode(valueOf(await sheetText(sheetLaw(site)!)));
    const chip = drawNative(own(code), [new Float32Array(placeWords({ site, radiusM, ...at })), pointWords(), new Float32Array(4 * SHEET_POINTS)], [across, Math.ceil(SHEET_POINTS / across)], 1).buffer as ArrayBuffer;
    const job: PageJob = { land: { seed: 1, gravity: 9.8, oldestGyr: 1, made: { site, radiusM, gravity: 9.8 } } as PageJob['land'], radiusM, ...at, side: SIDE, relief: true };
    const [maker, made] = [pageOf(job), pageOf({ ...job, chip })].map(({ page }) => (page as Patch).relief!) as [Float32Array, Float32Array];
    expect(made).toHaveLength(maker.length);
    const offM = Array.from(heightsOf(made), (h, n) => Math.abs(h - heightsOf(maker)[n]!)).sort((a, b) => a - b), wide = texelM(radiusM, level);
    const paint = Array.from(coverOf(made), (word, n) => Math.max(...[0, 8, 16, 24].map(bit => Math.abs((word >>> bit & 255) - (coverOf(maker)[n]! >>> bit & 255))))).sort((a, b) => a - b);
    const most = Math.floor(.99 * STORE * STORE);
    console.log(site, level, { texelM: wide, height99M: offM[most], heightMostM: offM.at(-1), paint99: paint[most], paintMost: paint.at(-1) });
    expect(offM[most]!).toBeLessThan(.01 * wide);
    expect(paint[most]!).toBeLessThanOrEqual(1);
  });

it('leaves to the maker the ground that 32 bits cannot place, and lands with standing rock or soils', () => {
  const near = tileForDirection([...PLACE].map(x => x * radiusM / 1000) as Vector3, radiusM, texelM(radiusM, 22));
  expect(sheetHolds(radiusM, near)).toBe(true);
  expect(sheetHolds(radiusM, { ...near, i: near.i + 2 ** 12 })).toBe(false);
  expect(sheetHolds(radiusM, { ...near, face: (near.face + 3) % 6 })).toBe(false);
  expect(sheetLaw('kind-column-coast')).toBeUndefined();
  expect(sheetLaw('kind-w-europa-ridges')).toBeUndefined();
});
