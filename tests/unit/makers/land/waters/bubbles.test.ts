import { expect, it } from 'vitest';
import { bubbleRows } from '../../../../../src/makers/land/waters/light/bubbles';
import { opticsAtDepth } from '../../../../../src/makers/land/waters/light/optics';
import { LIQUID_RECORDS } from '../../../../../src/makers/land/waters/liquids';

const sea = { chlorophyllMgM3: 0.1, cdomPerM: 0.005, siltGM3: 0, chalkPerM: 0 };

it('makes water lighter and closes it the more bubbles it holds, and leaves clear water as it was', () => {
  const rows = bubbleRows(LIQUID_RECORDS.water, sea);
  expect(rows[0]!.slice(0, 3)).toEqual([0, 0, 0]);
  expect(rows[0]![3]).toBeCloseTo(1, 6);
  for (let i = 1; i < rows.length; i++) {
    for (let cone = 0; cone < 3; cone++) expect(rows[i]![cone]!).toBeGreaterThan(rows[i - 1]![cone]!);
    expect(rows[i]![3]).toBeLessThan(rows[i - 1]![3]);
  }
  const { deepReflectanceLms: deep } = opticsAtDepth(LIQUID_RECORDS.water, sea, 0, 5778, 1000, 1, 1, 290);
  const [long, , short] = rows[7]!;
  expect(long).toBeGreaterThan(5 * deep[0]);
  expect(short).toBeGreaterThan(long);
  expect(rows[15]![0]).toBeLessThan(0.52);
});
