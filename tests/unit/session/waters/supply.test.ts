import { expect, it } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { RESOURCE_SURVEY_LEVEL, surfaceCellIndex, surfaceCells } from '../../../../src/makers/life/biospheres/fields';
import type { ChangeRecord } from '../../../../src/names/change/record';
import { runoffByRegion, waterAfterUse, waterSupply, WATER_WITHDRAWAL } from '../../../../src/session/waters/supply';
import type { Take } from '../../../../src/universe/address/faces';
import { placeKey } from '../../../../src/universe/address/place-key';
import { YEAR_S } from '../../../../src/universe/time/clock';

const galaxy = { level: 10, cell: [273, 448, 247] as [number, number, number], path: [0] };
const star = { seed: 11, at: [0, 0, 0] as [number, number, number], light: 1, age: 4.6, metals: 0, in: [8, 12, 3, 0, 17] as const };
const body = 'A1';
const address = placeKey({ galaxy: '10/273/448/247/0', star: star.in, body });
const withdrawal: ChangeRecord = {
  op: 'set', field: WATER_WITHDRAWAL, value: 2 * YEAR_S, since: '10', order: 0,
  address: { galaxy, star, body, ground: { face: 0, level: 1, i: 1, j: 1 } },
};
const routing = {
  cellM: 10e3, downstream: new Int32Array([1, -1, -1]),
  directions: new Float32Array([1, 0.2, 0.2, 1, 0.3, 0.3, -1, 0.3, 0.3]),
  runoffM3S: new Float64Array([3, 5, 7]), reachStarts: new Uint32Array([0]),
  meanDischargeM3S: new Float64Array([3, 8, 7]), throughShare: new Float64Array([1, 1, 1]),
};

it('assigns each parcel of runoff to its source region before routing', () => {
  const totals = runoffByRegion(routing);
  expect(totals[3]).toBe(8 * YEAR_S);
  expect(totals[7]).toBe(7 * YEAR_S);
  expect(totals.reduce((sum, amount) => sum + amount, 0)).toBe(15 * YEAR_S);
  const cells = surfaceCells(1e6, RESOURCE_SURVEY_LEVEL);
  expect(cells.map(({ spot }) => surfaceCellIndex(spot.direction, RESOURCE_SURVEY_LEVEL))).toEqual(cells.map((_, i) => i));
});

it('keeps dated water use in its region and sums what remains in the world', async () => {
  const take = (async () => succeeded({ of: async (place: { address: string }) => succeeded({
    records: place.address === address + '>ground 0/1/1/1' ? [withdrawal] : [],
  }) })) as Take;
  const before = await waterSupply({ address, moment: 9n }, 1e6, routing, take);
  const after = await waterSupply({ address, moment: 10n }, 1e6, routing, take);
  if (!before.ok) expect.fail(before.error.kind);
  if (!after.ok) expect.fail(after.error.kind);
  expect(before.value.afterUse).toMatchObject({ ok: true, value: { availableM3Yr: 15 * YEAR_S, withdrawnM3Yr: 0 } });
  expect(after.value.afterUse).toMatchObject({
    ok: true, value: { availableM3Yr: 13 * YEAR_S, withdrawnM3Yr: 2 * YEAR_S, causes: [{ from: '10', m3Yr: 2 * YEAR_S }] },
  });
  expect(after.value.regions[3]!.afterUse).toMatchObject({ ok: true, value: { availableM3Yr: 6 * YEAR_S } });
  expect(after.value.regions[7]!.afterUse).toMatchObject({ ok: true, value: { availableM3Yr: 7 * YEAR_S } });
  expect(waterAfterUse(0, 10n, [withdrawal])).toMatchObject({ ok: true, value: { availableM3Yr: 0, withdrawnM3Yr: 2 * YEAR_S } });
});
