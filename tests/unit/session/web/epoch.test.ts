import { expect, it } from 'vitest';
import { webTile, webTileName } from '../../../../src/engine/simulate/web/work';
import { openAddress } from '../../../../src/session/workers/address';
import { HOME } from '../../../../src/universe/address/home';
import { NONE } from '../../../../src/universe/common';
import { galaxiesOf } from '../../../../src/universe/census/causes';
import { keyOf, openCatalogue } from '../../../../src/universe/catalogue';
import { nowAt, TODAY } from '../../../../src/universe/time/now';
import { valueOf } from '../../names/value';

it('opens and streams the same epoch and galaxy causes', async () => {
  const seed = 1, how = { ...NONE, began: 8, gas: 0 }, at = keyOf(HOME);
  const now = valueOf(nowAt(how)), expected = openCatalogue({ seed, causes: galaxiesOf(how) });
  const opened = valueOf(await openAddress({ at, seed, how }));
  expect(opened.opened.params.stellarTimeMyr).toBeLessThan(0);
  expect(valueOf(opened.sky.recordNow(HOME, now.eta))).toEqual(valueOf(expected.recordNow(HOME, now.eta)));
  expect(opened.near.rows.count).toBeGreaterThan(0);
  expect(new Set(opened.near.rows.eta)).toEqual(new Set([now.eta]));
  const today = { seed, ...opened.near.key }, there = { ...today, now, causes: galaxiesOf(how) };
  expect(webTileName(there)).not.toBe(webTileName(today));
  expect(webTileName(there)).not.toBe(webTileName({ ...there, causes: undefined }));
  expect(valueOf(webTile(there)).rows).toEqual(opened.near.rows);
});

it('gets coarse populations from the same epoch and galaxy causes', () => {
  const seed = 1, usual = openCatalogue({ seed });
  expect(usual.standPopulation(TODAY)).toBeUndefined();
  const now = valueOf(nowAt({ ...NONE, began: 4 }));
  const changed = openCatalogue({ seed, causes: { gas: 0 } });
  const young = usual.standPopulation(now)!;
  expect(young[3]!.number).toBeGreaterThan(0);
  expect(young[3]!.lightSun).not.toBe(changed.standPopulation(now)![3]!.lightSun);
  expect(young[3]!.forms.reduce((a, b) => a + b)).toBeCloseTo(1, 12);
});

it('reports galaxy ages with the same recipe the page opened', async () => {
  const { galaxyAt } = await import('../../../../src/session/ages/verb');
  const how = { ...NONE, gas: 0 }, address = keyOf(HOME);
  expect(galaxyAt(1, address, how)?.path.causes).toEqual(galaxiesOf(how));
  expect(galaxyAt(1, address, NONE)?.path.causes).toBeUndefined();
});
