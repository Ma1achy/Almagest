import { rayed, raySteps } from '../../../../../src/makers/land/surfaces/relief/mare';
import { horizonLimitM } from '../../../../../src/makers/land/planet-sites/made/sky';
import { world } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import { ventSteps, ventsOf } from '../../../../../src/makers/land/surfaces/relief/vents';
import { WORLDS } from '../../../../../src/makers/land/surfaces/worlds';
import { expect, it } from 'vitest';
import { madeSheet, madeWorld, oldWorld } from '../../../../../src/makers/land/planet-sites/made';

it('keeps the heights of the horizon without allocating soil channels, even among stones', () => {
  const moon = madeWorld('moon', oldWorld('moon').R);
  for (const level of [3, 11, 15, 18]) {
    const middle = 32 * 2 ** level;
    const tile = [moon, 0, level, middle, middle, 16, 16] as const;
    const all = madeSheet(...tile), horizon = madeSheet(...tile, true);
    expect(horizon.c.byteLength).toBe(0);
    expect(horizon.map.byteLength).toBe(0);
    expect(horizon.h).toEqual(all.h);
  }
});

it('shares exact regional nodes with a neighbour and a parent but never a different face', () => {
  const moon = madeWorld('moon', oldWorld('moon').R);
  let calls = 0;
  const counted = { ...moon, broad: (...args: Parameters<typeof moon.broad>) => { calls++; moon.broad(...args); } };
  const middle = 32 * 2 ** 11;
  const read = (face: number, level: number, x: number) => {
    calls = 0;
    madeSheet(counted, face, level, x, 32 * 2 ** level, 16, 16);
    return calls;
  };
  const first = read(0, 11, middle);
  expect(first).toBeGreaterThan(0);
  expect(read(0, 11, middle + 16)).toBeLessThan(first);
  expect(read(0, 10, middle / 2)).toBeLessThan(first);
  expect(read(1, 11, middle)).toBe(first);
});

it('publishes only complete vent surveys when two pages open the same world', () => {
  const moon = { ...WORLDS.moon };
  const first = ventSteps(moon);
  expect(first.next().done).toBe(false);
  const second = ventSteps(moon);
  expect(second.next().done).toBe(false);
  let step = second.next();
  while (!step.done) step = second.next();
  expect(ventsOf(moon)).toBe(step.value);
  expect(step.value.rilles.length).toBeGreaterThan(0);
});

it('only bounds the horizon while the patch limit still bounds composed heights', () => {
  const moon = world({ made: 'moon', seed: 1, gravity: WORLDS.moon.g, oldestGyr: WORLDS.moon.age }, WORLDS.moon.R);
  expect(horizonLimitM(moon)).toBeCloseTo(WORLDS.moon.top);
  expect(horizonLimitM({ ...moon, changeM: () => WORLDS.moon.R })).toBe(Infinity);
});

it('can stop a cold search for rays before publishing wide craters', () => {
  const moon = { ...WORLDS.moon };
  expect(raySteps(moon).next().done).toBe(false);
  const run = raySteps(moon);
  let step = run.next();
  expect(step.done).toBe(false);
  while (!step.done) step = run.next();
  expect(rayed(moon)).toBe(step.value);
  expect(step.value.length).toBeGreaterThan(0);
});
