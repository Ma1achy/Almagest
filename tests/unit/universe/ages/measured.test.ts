import { expect, it } from 'vitest';
import { dot, len, sub, type Vector3 } from '../../../../src/core/math/vec';
import { livingPlanet } from '../../../../src/makers/land/planet-sites/living/of-body';
import { momentFromDeltaGyr } from '../../../../src/universe/ages/cosmic-time';
import { lifeOfSystem } from '../../../../src/universe/ages/system';
import { systemWithAge } from '../../../../src/universe/systems/dated';
import { laidSystem } from '../../../../src/universe/systems/laid';
import { places, turnOf } from '../../../../src/universe/systems/orbits/orbit';
import { bodyOf, massOf, siderealS, type StarSystem } from '../../../../src/universe/systems/record';
import { steps, YEAR_S, type Moment } from '../../../../src/universe/time/clock';
import { valueOf } from '../../names/value';

const today = laidSystem('sol'), life = lifeOfSystem(today.spec);
const DATES = { 'three billion years ago': momentFromDeltaGyr(-3), today: 0n, 'in a year': steps(YEAR_S), 'in a hundred years': steps(100 * YEAR_S), 'in two billion years': momentFromDeltaGyr(2) } as const;
function at(moment: Moment): StarSystem {
  const { system, ageGyr } = valueOf(life.at(moment));
  return systemWithAge(system, ageGyr);
}
const DEG = 180 / Math.PI;

function face(system: StarSystem, id: string, about: string, moment: Moment): { offDeg: number; turnsDeg: number } {
  const body = bodyOf(system, id)!, [x, y, pole] = turnOf(system, body, moment), where = places(system, moment), home = sub(where.get(about)!, where.get(id)!);
  const flat = [dot(home, x), dot(home, y)] as const, later = turnOf(system, body, moment + steps(3600))[0];
  const turned: Vector3 = [later[1] * x[2] - later[2] * x[1], later[2] * x[0] - later[0] * x[2], later[0] * x[1] - later[1] * x[0]];
  return { offDeg: Math.atan2(flat[1], flat[0]) * DEG, turnsDeg: -Math.asin(dot(turned, pole) / len(pole)) * DEG };
}

it.each(Object.entries(DATES))('turns the Moon once in a month, with the same side to the Earth: %s', (_, moment) => {
  const system = at(moment), moon = bodyOf(system, 'Moon')!, { offDeg, turnsDeg } = face(system, 'Moon', 'Earth', moment);
  // source: the Moon sways by up to 8 degrees in longitude
  expect(Math.abs(offDeg)).toBeLessThan(8.5);
  expect(moon.day / siderealS(moon.orbit!, massOf(system, 'Earth') + moon.mass)).toBeCloseTo(1, 9);
  expect(turnsDeg).toBeCloseTo(360 * 3600 / moon.day, 6);
});

it.each(Object.entries(DATES))('turns Triton backwards, with the same side to Neptune: %s', (_, moment) => {
  const system = at(moment), triton = bodyOf(system, 'Triton')!, now = face(today, 'Triton', 'Neptune', 0n), then = face(system, 'Triton', 'Neptune', moment);
  expect(triton.day).toBeLessThan(0);
  expect(Math.sign(then.turnsDeg)).toBe(Math.sign(now.turnsDeg));
  expect(Math.abs(then.offDeg - now.offDeg)).toBeLessThan(.5);
});

it('holds the measured heat and warmth for today, and lets them go with the law of ages at other dates', () => {
  const read = (moment: Moment) => {
    const system = at(moment), heat = (id: string) => bodyOf(system, id)!.intrinsicFluxWm2!;
    return { jupiter: heat('Jupiter'), earth: heat('Earth'), venusK: bodyOf(system, 'Venus')!.surfaceWarmthK!, oxygen: livingPlanet(system, bodyOf(system, 'Earth')!).gases.o2 ?? 0 };
  };
  const [past, now, year, century, later] = Object.values(DATES).map(read) as [ReturnType<typeof read>, ...ReturnType<typeof read>[]];
  expect(now!.jupiter).toBe(7.485);
  expect(now!.earth).toBe(.092);
  expect(now!.venusK).toBe(bodyOf(today, 'Venus')!.surfaceWarmthK);
  for (const near of [year!, century!]) for (const key of ['jupiter', 'earth', 'venusK', 'oxygen'] as const) expect(near[key] / now![key], key).toBeCloseTo(1, 4);
  for (const key of ['jupiter', 'earth'] as const) {
    expect(past[key], key).toBeGreaterThan(now![key] * 1.2);
    expect(later![key], key).toBeLessThan(now![key]);
  }
  expect(past.oxygen).toBeLessThan(now!.oxygen / 10);
  expect(past.venusK).toBeLessThan(now!.venusK);
  expect(later!.venusK).toBeGreaterThan(now!.venusK);
});
