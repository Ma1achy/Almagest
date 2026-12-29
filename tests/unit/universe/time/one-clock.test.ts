import { valueOf } from '../../names/value';
import { cosmicInstantAt, momentAtCosmicGyr } from '../../../../src/universe/ages/cosmic-time';
import { momentAt } from '../../../../src/universe/catalogue/members';
import { expect, it } from 'vitest';
import { filmMoment, SECOND, steps, UniverseClock, YEAR_S } from '../../../../src/universe/time/clock';
import { defaultCosmology } from '../../../../src/core/physics/cosmology';
import { commonIn, NONE } from '../../../../src/universe/common';
import { END_OF_LAWS, nowIn, TODAY } from '../../../../src/universe/time/now';
import { STAGE_SECONDS } from '../../../../src/makers/cosmos/galaxy/sim/merger/time';

const cosmos = defaultCosmology();

const billion = steps(YEAR_S * 1e9);

it('carries fractions both ways, at playback pace and across rate changes, but never across a seek', () => {
  for (const pace of [1, -1, 86400, 2.1 * STAGE_SECONDS]) {
    const c = new UniverseClock(-billion);
    for (let i = 0; i < 60; i++) c.pass(1 / 60, pace);
    expect(c.now).toBe(-billion + steps(pace));
    for (let i = 0; i < 24; i++) c.pass(1 / 24, -pace);
    expect(c.now).toBe(-billion);
  }
  const c = new UniverseClock(), quarter = 2 ** -34;
  c.pass(quarter, 1); c.pass(quarter, 2);
  expect(c.now).toBe(1n);
  c.now = 0n; c.pass(quarter, 1);
  expect(c.now).toBe(0n);
  c.now = 0n;
  c.pass(1e9 * YEAR_S, 1);
  c.pass(2 ** -32, 1);
  expect(c.now).toBe(billion + 1n);
  c.pass(-1e9 * YEAR_S, 1);
  expect(c.now).toBe(1n);
  expect(filmMoment(0n, 60, 1 / 60)).toBe(SECOND);
  expect(filmMoment(0n, -60, 1 / 60)).toBe(-SECOND);
  c.now = (1n << 95n) - 1n;
  expect(() => c.pass(1, 1)).toThrow(RangeError);
  c.pass(1, -1);
  expect(c.now).toBe((1n << 95n) - 1n - SECOND);
});

it('uses elapsed Julian years from the chosen age, holding both ends of the catalogue', () => {
  const young = commonIn({ began: 6 });
  expect(nowIn(NONE, -billion).eta).toBeLessThan(TODAY.eta);
  expect(cosmos.ageGyr(cosmos.redshiftAtEtaMpc(nowIn(young, billion).eta))).toBeCloseTo(7, 2);
  expect(nowIn(young, -billion)).toEqual(nowIn(commonIn({ began: 5 })));
  expect(nowIn(NONE, billion).eta).toBeGreaterThan(TODAY.eta);
  expect(nowIn(young, 100n * billion)).toBe(END_OF_LAWS);
  expect(nowIn(NONE, -100n * billion)).toEqual(nowIn(young, -200n * billion));
  expect(nowIn(NONE, 0n)).toBe(TODAY);
});

it('uses the same age before the catalogue begins and for every catalogue member', () => {
  for (const z of [0, .1, 3, 10, 60, 1100]) {
    const age = cosmos.ageGyr(z);
    const instant = valueOf(cosmicInstantAt(momentAtCosmicGyr(age)));
    expect(instant.redshift).toBeCloseTo(z, 7);
    expect(instant.etaMpc).toBeCloseTo(cosmos.etaMpc(z), 7);
    expect(momentAt(z).t).toBe(age);
  }
});

it('holds visits at the first catalogue age while the physical clock continues earlier', () => {
  expect(nowIn(NONE, -100n * billion)).toEqual(nowIn(NONE, steps((cosmos.ageGyr(40) - cosmos.ageGyr(0)) * YEAR_S * 1e9)));
});

it('keeps the same ticks through rate changes that advance no time', () => {
  const steady = new UniverseClock(), paused = new UniverseClock(), pace = 1e9;
  for (let i = 0; i < 60; i++) {
    steady.pass(1 / 60, pace);
    paused.pass(1 / 60, pace);
    paused.pass(0, -pace);
    paused.pass(1 / 60, 0);
  }
  expect(paused.now).toBe(steady.now);
});
