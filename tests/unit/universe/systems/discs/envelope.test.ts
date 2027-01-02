import { expect, it } from 'vitest';
import { systemAt } from '../../../../../src/universe/births/face';
import { cavityHalfRad, fallingDustKgM3, wallLean, wallPower } from '../../../../../src/universe/systems/discs/envelope';
import { SUN_KG } from '../../../../../src/universe/systems/record';
import { YEAR_S } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';

const degrees = (years: number) => cavityHalfRad(years) * 180 / Math.PI;

it('opens the envelope wider as its star grows older, until it is a right angle wide', () => {
  // source: arXiv:astro-ph/0605139, log(full angle) = .7 + .26 log(years)
  expect(degrees(1e4)).toBeCloseTo(10 ** (.7 + .26 * 4) / 2, 2);
  expect(degrees(3e5)).toBe(45);
  for (const years of [1e3, 1e4, 5e4]) expect(degrees(2 * years)).toBeGreaterThan(degrees(years));
});

it('puts the wall where the angle says, in both records', () => {
  for (const years of [3e3, 2e4, 1e5]) {
    const half = cavityHalfRad(years), across = (1000 / wallPower(half)) ** (2 / 3);
    expect(Math.atan2(across, 1000)).toBeCloseTo(half, 6);
    expect(Math.atan(wallLean(half))).toBeCloseTo(half, 6);
  }
});

it('gives a seeded star as much dust about it as falls on it', () => {
  let seen = 0;
  for (const seed of [3, 23, 41]) {
    const { infall, youngDiscParams, hostMassKg } = valueOf(systemAt({ seed, mass: 1, age: 1e-4, metals: 0, stars: 1 }, 0n)).discs[0]!;
    if (!infall.active) continue;
    seen++;
    // source: Ulrich 1976, all that goes through a ball at the speed of free fall; grams a square centimetre and an au, a hundredth of it dust
    const gCm3 = fallingDustKgM3(infall.infallKgPerS, hostMassKg, 1000) / 1000;
    expect(youngDiscParams.env! / (gCm3 * 1.495978707e13)).toBeCloseTo(1, 6);
    expect(youngDiscParams.cavw).toBeCloseTo(Math.tan(infall.cavityHalfAngleRad), 9);
  }
  expect(seen).toBeGreaterThan(0);
  // source: Ulrich 1976 by hand: 3e17 kg/s onto half a sun, a thousand au out
  expect(fallingDustKgM3(3e17, .5 * SUN_KG, 1000) * 100).toBeCloseTo(1.6e-15, 16);
});

it('lets a star gather what its envelope gives it, no more and no less', () => {
  const at = (age: number) => valueOf(systemAt({ seed: 23, mass: 1, age, metals: 0, stars: 1 }, 0n)).discs[0]!, years = 2000;
  for (const age of [5e-5, 1e-4, 3e-4]) {
    const before = at(age - years / 2e9), now = at(age), after = at(age + years / 2e9), gainedKgPerS = (after.hostMassKg - before.hostMassKg) / (years * YEAR_S);
    // source: src/universe/births/infall.ts, two fifths of what falls stay in the star
    expect(.4 * now.infall.infallKgPerS / gainedKgPerS).toBeCloseTo(1, 1);
  }
});
