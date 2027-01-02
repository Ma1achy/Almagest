import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import * as hills from '../../../../../src/makers/land/terrain/hills';
import { ventsOf } from '../../../../../src/makers/land/surfaces/relief/vents';
import { atOnce } from '../../../../../src/core/workers/steps';
import { WORLDS } from '../../../../../src/makers/land/surfaces/worlds';
import { wideCraters, wideCraterSteps } from '../../../../../src/makers/land/surfaces/relief/craters';

it('filters the wide survey before making records without changing their order or publishing a partial world', () => {
  const world = { ...WORLDS.moon };
  const young = (n1: number) => n1 < 0.001;
  const visible = atOnce(wideCraterSteps(world, young));
  const all = wideCraters(world);
  expect(visible.length).toBeGreaterThan(0);
  expect(visible.length).toBeLessThan(all.length);
  expect(visible).toEqual(all.filter(k => young(k.n1)));
  expect(atOnce(wideCraterSteps(world, young))).toEqual(visible);
});

it('keeps the scalar ground, flooded craters and soils across full blocks and partial edges', async () => {
  const { madeSheet, madeWorld } = await import('../../../../../src/makers/land/planet-sites/made');
  const moon = madeWorld('moon', WORLDS.moon.R, 65026);
  let blocks = 0;
  const scalar = { ...moon, piece: function* (...args: Parameters<typeof moon.piece>) {
    const patch = yield* moon.piece(...args);
    if (patch.highland) blocks++;
    patch.highland = undefined;
    return patch;
  } };
  for (const level of [3, 11, 15]) {
    const mid = 32 * 2 ** level;
    const area = [0, level, mid - 128, mid - 64, 21, 19] as const;
    const reference = madeSheet(scalar, ...area);
    expect(madeSheet(moon, ...area)).toEqual(reference);
  }
  expect(blocks).toBe(3);
});

it('batches vent trials up to the next possible dome without changing the seeded draws', () => {
  const survey = vi.spyOn(hills, 'crustFields');
  try {
    const vents = ventsOf({ ...WORLDS.moon });
    expect(survey.mock.calls.some(([directions]) => directions.length > 1)).toBe(true);
    // source: SHA-256 of the seed 9 survey from before batching, with the six face searches.
    expect(createHash('sha256').update(JSON.stringify(vents)).digest('hex')).toBe('769927660c4ed390a5f730dfb55b5f58882df10d5c5a7bf3cd3345a8b37c3932');
  } finally {
    survey.mockRestore();
  }
});

it('omits soil-only stamps from a horizon without losing their spots from the next page', async () => {
  const { showsStamp, bowlWeight } = await import('../../../../../src/makers/land/terrain/craters-stamp');
  const { madeWorld, madeSheet } = await import('../../../../../src/makers/land/planet-sites/made');
  const moon = madeWorld('moon', WORLDS.moon.R, 65028);
  const impact = wideCraters(WORLDS.moon)[0]!;
  const spot = { ...impact, dug: 1, left: 0 };
  expect(bowlWeight(spot.R, 2 * spot.R)).toBe(0);
  expect(showsStamp(spot, 2 * spot.R, true)).toBe(false);
  expect(showsStamp(spot, 2 * spot.R, false)).toBe(true);
  expect(showsStamp({ ...spot, dug: 0 }, 2 * spot.R, false)).toBe(false);
  const mid = 32 * 2 ** 7;
  const area = [0, 7, mid, mid, 16, 16] as const;
  const horizon = madeSheet(moon, ...area, true);
  const full = madeSheet(moon, ...area);
  expect(horizon.h).toEqual(full.h);
  const { patchSteps } = await import('../../../../../src/makers/land/surfaces/relief/height');
  const world = { ...WORLDS.moon, seed: 65028 };
  const independent = { ...moon, piece: (...args: Parameters<typeof moon.piece>) => patchSteps(world, ...args) };
  expect(madeSheet(independent, ...area)).toEqual(full);
});

it('keeps the same seeded impacts in the same order when screening the survey by age and wear', async () => {
  const { exposure, gather } = await import('../../../../../src/makers/land/surfaces/relief/craters');
  const w = WORLDS.moon;
  const query = [[w.R, 0, 0] as [number, number, number], 6e4, w.R, exposure(w.age), w.craters!, w.seed + 901, 1000] as const;
  const all: Parameters<typeof gather>[7] = [], selected: typeof all = [];
  gather(...query, all);
  const visible = (n1: number) => n1 > 0.001;
  const keep = (radiusM: number, fresh: number, left: number) => radiusM > 1100 || fresh > 0.05 || left > 0.6;
  gather(...query, selected, { visible, keep });
  expect(selected.length).toBeGreaterThan(0);
  expect(selected.length).toBeLessThan(all.length);
  expect(selected).toEqual(all.filter(k => visible(k.n1) && keep(k.R, k.fresh, k.left)));
});
