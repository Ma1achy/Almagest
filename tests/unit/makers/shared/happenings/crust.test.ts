import { expect, it } from 'vitest';
import { surfaceOf } from '../../../../../src/session/star-systems/scene';
import { smoothAt, type CrustCause } from '../../../../../src/makers/land/planet-sites/living/crust';
import { readAt } from '../../../../../src/makers/land/planet-sites/living/globe';
import { globeOf } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { quakes } from '../../../../../src/makers/shared/happenings/ground';
import { steps, YEAR_S } from '../../../../../src/universe/time/clock';
import { makeSystem } from '../../../../../src/universe/systems/make';

function livingWorld() {
  for (let seed = 0; seed < 400; seed++) {
    const system = makeSystem({ seed, mass: 1, age: 4.6, metals: 0 });
    for (const body of system.bodies) {
      const { planet } = surfaceOf(system, body, 0n);
      if (planet && (planet.tectonics as CrustCause | undefined)?.interior?.plateSpeedMmYr) return { system, body, planet };
    }
  }
  throw Error('No living world with moving plates in 400 systems');
}

it('a world that lives quakes along its plates, and erupts at its volcanoes', () => {
  const { body, planet } = livingWorld();
  const crust = globeOf(planet, body.radius).crust!;
  const law = quakes({ address: 'one', seed: 1, radiusM: body.radius }, { nodesAcross: crust.n, yearlyPer10000Km2: crust.quakes });
  const areaM2 = 4 * Math.PI * body.radius ** 2, mean = Array.from({ length: 20_000 }, (_, k) => { const z = 1 - (2 * k + 1) / 20_000, a = 2.399963 * k, q = Math.sqrt(1 - z * z); return readAt(crust.quakes, crust.n, [q * Math.cos(a), q * Math.sin(a), z]); }).reduce((a, b) => a + b) / 20_000;
  const yearly = mean * areaM2 / 1e10, expected = 60, told = law.between({ from: 0n, to: steps(YEAR_S * expected / yearly), least: 5 });
  const list = told.happenings.filter(h => !h.parent && h.strength >= 5 && h.start >= 0n);
  expect(told.tooMany).toEqual([]);
  expect(Math.abs(list.length - expected)).toBeLessThan(5 * Math.sqrt(expected) + 0.1 * expected);
  const there = list.reduce((sum, h) => sum + smoothAt(crust.quakes, crust.n, h.onGround!, readAt), 0) / list.length;
  expect(there).toBeGreaterThan(1.5 * mean);
});
