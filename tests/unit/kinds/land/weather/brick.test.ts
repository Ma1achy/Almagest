import { METHANE_VAPOUR, WATER_VAPOUR } from '../../../../../src/core/physics/matter/vapour';
import { billows } from '../../../../../src/kinds/land/weather/columns/billows';
import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import type { WeatherSample } from '../../../../../src/makers/land/weather/sky/column';
import { facesFor } from '../../../../../src/session/plug/faces';
import type { Plug } from '../../../../../src/session/plug/contract';
import { NONE } from '../../../../../src/universe/common';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { cloudBrick } from '../../../../../src/kinds/land/weather/columns/brick';
import plug from '../../../../../src/kinds/land/weather/plug';
import { cloudShare } from '../../../../../src/makers/shared/particles/cover';

const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' });
const radiusM = 1e6;
const column = {
  moment: 0n,
  wind: { mixedDepthM: 100 },
  lift: { freezingLevelM: 300, glaciationLevelM: 400 },
  sky: {
    fog: { depthM: 25, extinctionPerKm: 10, iceShare: 0 },
    sheets: [{ baseM: 100, topM: 200, iceShare: 1, cover: 1, cellWidthM: 500, extinctionPerKm: 3 }],
    heaps: { baseM: 200, depthM: 300, cover: 1, halfWidthM: 100 },
    storm: { intensity: 0 }, dust: { opticalDepth: 0.3 },
  },
} as unknown as WeatherSample;
const box = { leastM: [radiusM, -0.5, -0.5], mostM: [radiusM + 600, 0.5, 0.5] } as const;
const bounds = { leastM: [...box.leastM], mostM: [...box.mostM] } satisfies import('../../../../../src/universe/address/faces').Box;
const weather = { at: () => succeeded(column), windMS: () => failed({ kind: 'part-not-in-yet', what: 'wind' }) };

it('integrates fog and decks through thin cells and weights ice by mass at coarser levels', async () => {
  const input: Plug = { id: 'air', name: 'Air', ticket: 'test', gives: {
    weather: { open: async () => ({ of: async ({ moment }) => succeeded({ ...weather,
      at: () => succeeded(moment === 0n ? column : { ...column, sky: { ...column.sky, sheets: [] } }) }) }) },
    waters: { open: async () => ({ of: async () => succeeded({ at: () => succeeded({ surfacePresent: false, bedHeightM: 0 } as import('../../../../../src/makers/land/waters/face').WaterReading) }) }) },
    crust: { open: async () => ({ of: async () => succeeded({ surface: { radiusM }, at: weather.windMS } as unknown as import('../../../../../src/makers/land/planet-sites/living/gives').Crust) }) },
  } };
  const face = await facesFor([input, plug], { seed: 21, how: { ...NONE, systems: { 'cloud-volumes.grow': 0 } } })(plug)('clouds');
  if (!face.ok) return expect.fail(face.error.kind);
  const first = await face.value.of({ address, moment: 0n });
  if (!first.ok) return expect.fail(first.error.kind);
  const fine = first.value.brick(bounds, 100), coarse = first.value.brick(bounds, 600);
  if (!fine.ok || !coarse.ok) return expect.fail('expected both resolutions');
  const { waterKgM3, iceShare } = fine.value;
  expect(fine.value.cells).toEqual([6, 1, 1]);
  expect(waterKgM3[0]).toBeCloseTo(10 * 0.25 * 9 / 1.5e6, 8);
  expect(waterKgM3[1]).toBeCloseTo(3 * 40 / 1.5e6, 8);
  expect([...iceShare]).toEqual([0, 1, 0, 0.5, 1, 0]);
  expect(waterKgM3[5]).toBe(0);
  const total = waterKgM3.reduce((sum, n) => sum + n, 0);
  expect(coarse.value.waterKgM3[0]).toBeCloseTo(total / 6, 6);
  expect(coarse.value.iceShare[0]).toBeCloseTo(waterKgM3.reduce((sum, n, i) => sum + n * iceShare[i]!, 0) / total, 6);
  const later = await face.value.of({ address, moment: 1n });
  if (!later.ok) return expect.fail(later.error.kind);
  const changed = later.value.brick(bounds, 100);
  expect(changed.ok && changed.value.waterKgM3[1]).toBe(0);
  expect(first.value.brick(bounds, 100)).toEqual(fine);
});

it('refuses impossible bricks and passes through failed weather instead of clearing the cell', () => {
  const query = { ...bounds, radiusM };
  for (const width of [0, Infinity, 1e-9]) expect(cloudBrick(weather, 1, query, width)).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  expect(cloudBrick({ ...weather, at: weather.windMS }, 1, query, 100)).toEqual(weather.windMS());
});

it('resolves seeded clear gaps and cloudy patches without changing the unresolved cover', () => {
  const sample = (seed: number, cellM: number) => cloudShare({ surfaceM: [radiusM, 0, 0], seed, cellM }, 'heaps', 400, 0.5);
  const values = Array.from({ length: 32 }, (_, seed) => sample(seed, 1));
  expect(Math.min(...values)).toBeLessThan(0.01);
  expect(Math.max(...values)).toBeGreaterThan(0.99);
  expect(sample(3, 1)).toBe(values[3]);
  expect(sample(3, 400)).toBe(0.5);
  expect(sample(3, 399.999)).toBeCloseTo(0.5, 4);
  expect(Math.min(...values)).toBe(0);
});

it('carries the material of each deck and the falling flux beneath it into the same brick', () => {
  const air = { ...column, vapour: WATER_VAPOUR, sky: { ...column.sky,
    precipitation: { kind: 'rain' as const, groundRateMmH: 2, cloudBaseRateMmH: 6, cloudBaseM: 100, showeriness: 0, virga: false },
    sheets: [{ ...column.sky.sheets[0]!, condensate: METHANE_VAPOUR, iceShare: 0 }],
  } };
  const query = cloudBrick({ ...weather, at: () => succeeded(air) }, 1, { ...bounds, radiusM }, 100);
  if (!query.ok) return expect.fail(query.error.kind);
  const brick = query.value;
  expect(brick.rainPerKm[0]).toBeCloseTo(4 * 0.12);
  expect(brick.rainPerKm[1]).toBe(0);
  expect(brick.radiusUm[1]).toBe(8);
  expect(brick.extinctionPerKm[1]).toBe(3);
  expect(brick.cover[1]).toBe(1);
  expect(brick.refractiveIndex[1]).toBeCloseTo(METHANE_VAPOUR.refractiveIndex);
});

it('keeps a tower rooted and resolves different billows on the way up without tiling', () => {
  const place = { seed: 9, surfaceM: [radiusM, 20, 300] as [number, number, number], cellM: 1 };
  expect(billows(place, 0, 256, 1)).toEqual(place);
  expect(billows({ ...place, cellM: 256 }, 100, 256, 1).surfaceM).toEqual(place.surfaceM);
  const high = billows(place, 500, 256, 1);
  expect(high).not.toEqual(billows(place, 500 + 128 * 256, 256, 1));
  expect(high).not.toEqual(billows(place, 500, 256, 0));
  expect(high).toEqual(billows(place, 500, 256, 1));
});

it('takes droplet size from a layer regardless of its name', () => {
  const sheets = [{ ...column.sky.sheets[0]!, radiusUm: 13, iceShare: 0 }];
  const air = { ...column, sky: { ...column.sky, sheets } };
  const read = cloudBrick({ ...weather, at: () => succeeded(air) }, 1, { ...bounds, radiusM }, 100);
  expect(read.ok && read.value.radiusUm[1]).toBe(13);
});

it('retains a half-covered cell and the mass of its eight children across a weather boundary', () => {
  const clear = { ...column, sky: { ...column.sky, sheets: [] } };
  const split = { ...weather, at: ({ direction }: { direction: readonly number[] }) => succeeded(direction[1]! > 0 ? column : clear) };
  const region = { leastM: [radiusM + 125, -25, -25], mostM: [radiusM + 175, 25, 25], radiusM } satisfies import('../../../../../src/engine/render/volume/clouds/gives').AtmosphericBox;
  const coarse = cloudBrick(split, 1, region, 50), fine = cloudBrick(split, 1, region, 25);
  if (!coarse.ok || !fine.ok) return expect.fail('Both cells must be inside the deck.');
  expect(coarse.value.cover[0]).toBeCloseTo(0.5, 6);
  expect(coarse.value.waterKgM3[0]).toBeCloseTo(fine.value.waterKgM3.reduce((sum, value) => sum + value, 0) / 8, 9);
  expect(coarse.value.iceShare[0]).toBe(1);
  expect(coarse.value.extinctionPerKm[0]).toBeCloseTo(1.5);
});
