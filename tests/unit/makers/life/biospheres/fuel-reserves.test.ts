import { expect, it } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { surveyFuel } from '../../../../../src/makers/life/biospheres/habitat/fuel-survey';
import { burialWindows, fuelsAt } from '../../../../../src/makers/life/biospheres/habitat/fuels';
import { NO_MATTER } from '../../../../../src/makers/life/biospheres/habitat/matter';
import type { PlaceWeb } from '../../../../../src/makers/life/biospheres/web';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { YEAR_STEPS } from '../../../../../src/universe/time/clock';
import { EARTH_M } from '../../../../../src/universe/systems/record';

const parts = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] as const, body: 'A1' };

it('uses each dated habitat and separates the two kinds of burial on the same coast', () => {
  const since = -100_000_000n * YEAR_STEPS, windows = burialWindows(0n, since);
  const sample = (date: bigint) => ({
    species: [],
    matter: { buriedByRealm: {
      dry: { ...NO_MATTER, C: date === windows.at(-1)!.buriedAt ? 1 : 0 },
      wet: { ...NO_MATTER, C: date === windows.at(-1)!.buriedAt ? 2 : 0 },
    } },
  });
  const sampled: bigint[] = [];
  const found = fuelsAt((_dir, date) => { sampled.push(date); return succeeded(sample(date)); }, [1, 0, 0], 0n, windows);
  if (!found.ok) expect.fail(found.error.kind);
  expect(sampled).toEqual([0n, ...windows.map(window => window.buriedAt)]);
  expect(found.value.beds.map(bed => [bed.laidIn, bed.now])).toEqual([['land', 'coal'], ['water', 'oil and gas']]);
  expect(found.value.beds[1]!.kgCM2).toBe(2 * found.value.beds[0]!.kgCM2);
  expect(found.value.beds[0]!.fromYr).toBe(100_000_000);
  expect(burialWindows(since, since)).toEqual([]);
});

it('adds up carbon, area and rain from the same regional contributions', () => {
  const read = surveyFuel(
    { address: placeKey(parts), moment: 0n }, parts, EARTH_M,
    () => succeeded({ place: { landShare: 0.3, dry: { rainMmYr: 1000 } }, cover: { share: 0.5 } } as PlaceWeb),
    () => succeeded({ buriedKgCM2: 3, livingKgCM2: 0, beds: [{ kgCM2: 2, laidIn: 'land', now: 'coal', buriedAt: '-1', fromYr: 1e8, toYr: 5e7 }] }),
  );
  if (!read.ok) expect.fail(read.error.kind);
  const { regions, fossilFuelKgC, rainMYr, woodShare } = read.value;
  expect(new Set(regions.map(region => region.address)).size).toBe(regions.length);
  expect(fossilFuelKgC).toBe(regions.reduce((sum, region) => sum + region.fossilFuelKgC, 0));
  expect(fossilFuelKgC / (4 * Math.PI * EARTH_M ** 2)).toBeCloseTo(2, 12);
  expect(rainMYr).toBeCloseTo(1, 12);
  expect(woodShare).toBe(0.5);
  expect(read.value.fuelForPeopleJ).toEqual({
    ok: false, error: { kind: 'part-not-in-yet', what: 'recoverable fuel from mature buried carbon' },
  });
});

it('gives a physical reason when there is no buried fuel', () => {
  const read = surveyFuel(
    { address: placeKey(parts), moment: 0n }, parts, EARTH_M,
    () => succeeded({ place: { landShare: 0 }, cover: { share: 0 } } as PlaceWeb),
    () => succeeded({ buriedKgCM2: 0, livingKgCM2: 0, beds: [] }),
  );
  expect(read).toMatchObject({
    ok: true, value: { fossilFuelKgC: 0, fuelForPeopleJ: { ok: true, value: 0 }, why: 'No organic burial survives in the surveyed habitats' },
  });
});

it('credits only the dated fraction that mining geology says can be recovered', () => {
  const dates: bigint[] = [];
  const read = surveyFuel(
    { address: placeKey(parts), moment: 0n }, parts, EARTH_M,
    () => succeeded({ place: { landShare: 1, dry: { rainMmYr: 1000 } }, cover: { share: 0.5 } } as PlaceWeb),
    () => succeeded({
      buriedKgCM2: 3, livingKgCM2: 0, beds: [
        { kgCM2: 2, laidIn: 'land', now: 'coal', buriedAt: '-10', fromYr: 1e8, toYr: 5e7 },
        { kgCM2: 1, laidIn: 'land', now: 'peat', buriedAt: '-1', fromYr: 1e4, toYr: 0 },
      ],
    }),
    (_spot, date) => {
      dates.push(date);
      return succeeded({ recoverableShare: 0.25, heatJPerKgC: 30e6, why: 'The seam is inside the excavation' });
    },
  );
  if (!read.ok) expect.fail(read.error.kind);
  expect(new Set(dates)).toEqual(new Set([-10n]));
  const energy = read.value.fuelForPeopleJ;
  if (!energy.ok) expect.fail(energy.error.kind);
  expect(energy.value / read.value.fossilFuelKgC).toBeCloseTo(0.25 * 30e6, 4);
});
