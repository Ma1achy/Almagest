import { expect, it } from 'vitest';
import { TAU, len, sub } from '../../../../../src/core/math/vec';
import { anomaly, atTime, axes, timeOf } from '../../../../../src/core/physics/orbits/conic';
import { along, eccentricAnomaly, meanTurnAt, stateAtTurn } from '../../../../../src/core/physics/orbits/ellipse';
import { kepler3, orbitalPeriodS } from '../../../../../src/core/physics/orbits/period';
import { repelled } from '../../../../../src/core/physics/orbits/repulsion';
import { orbit } from '../../../../../src/observe/sky/ephemeris';

it('gives systems, trips and the observed sky the same position from a circle to e = 0.99', () => {
  let worst = 0;
  for (let i = 0; i <= 99; i++) for (let j = -64; j <= 64; j++) {
    const e = i / 100, turn = j / 128;
    const inc = j * .009, node = i * .062, peri = (i + j) * .033;
    const elements = { a: 1, e, inc, node, peri };
    const path = { ...elements, mu: 1, q: 1 - e, tp: 0 };
    const where = atTime(path, TAU * turn).r;
    const angle = eccentricAnomaly(turn, e);
    const system = along(elements, angle);
    const sky = orbit(1, e, inc * 360 / TAU, node * 360 / TAU, peri * 360 / TAU, 360 * turn);
    worst = Math.max(worst, len(sub(system, where)) / len(where), len(sub(sky, where)) / len(where));
  }
  expect(worst).toBeLessThan(1e-12);
});

it('keeps the mean turn near periapsis and across a full revolution', () => {
  // source: Murray & Dermott 1999 equations 2.46 and 2.52, 65 decimal digits, true anomaly -59/128 turns.
  expect(meanTurnAt(-59 / 128 * TAU, .97)).toBeCloseTo(-.09570393414299138, 14);
  for (const e of [0, .5, .99]) {
    expect(eccentricAnomaly(0, e)).toBe(0);
    expect(eccentricAnomaly(1, e)).toBe(0);
    expect(eccentricAnomaly(-.125, e)).toBe(eccentricAnomaly(.875, e));
  }
});

it('inverts the flight time on a parabola and both branches of a hyperbolic passage', () => {
  let worst = 0;
  for (const e of [1, 1.01, 1.5, 3]) for (let j = -1024; j <= 1024; j++) {
    const seconds = j / 64;
    const back = timeOf(1, 1, e, anomaly(1, 1, e, seconds));
    worst = Math.max(worst, seconds === 0 ? Math.abs(back) : Math.abs((back - seconds) / seconds));
  }
  expect(worst).toBeLessThan(1e-12);
});

it('uses total mass in kg and semimajor axis in metres for the period in seconds', () => {
  // source: CODATA 2018 G, with unit gravitational parameter and unit radius.
  expect(kepler3(1, 1 / 6.6743e-11)).toBeCloseTo(TAU, 14);
  expect(orbitalPeriodS(4, 1)).toBe(8 * TAU);
});

it('keeps the orbit normal exactly in the equatorial plane at a quarter turn', () => {
  const [, , pole] = axes({ inc: TAU / 4, node: 0, peri: 0 });
  expect(Math.abs(pole[2])).toBe(0);
});

it('conserves energy through closest approach under repulsion', () => {
  const path: Parameters<typeof repelled>[0] = { a: 1, mu: 1, e: 2, x: [1, 0, 0], y: [0, 1, 0], tp: 0 };
  for (const t of [-12, 0, 12]) {
    const { r, v } = repelled(path, t);
    expect(len(v) ** 2 / 2 + 1 / len(r)).toBeCloseTo(.5, 14);
    expect(Math.sign(r[1])).toBe(Math.sign(t));
  }
});

it('scales a unit orbit to metres and seconds with the same velocity as a timed conic', () => {
  let worst = 0;
  for (let i = 0; i <= 99; i++) for (let j = -64; j <= 64; j++) {
    const a = 1e8, mu = 4e14, e = i / 100, turn = j / 128;
    const orbit = { a, mu, e, q: a * (1 - e), tp: 0, inc: .1, node: .2, peri: .3 };
    const periodS = orbitalPeriodS(a, mu);
    const state = stateAtTurn(orbit, turn, periodS, axes(orbit));
    const timed = atTime(orbit, turn * periodS);
    worst = Math.max(worst, len(sub(state.v, timed.v)) / len(timed.v), len(sub(state.r, timed.r)) / len(timed.r));
  }
  expect(worst).toBeLessThan(1e-12);
});
