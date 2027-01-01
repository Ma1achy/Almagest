import { expect, it } from 'vitest';
import { surfaceOf } from '../../../../../src/session/star-systems/scene';
import { smoothAt, type CrustCause } from '../../../../../src/makers/land/planet-sites/living/crust';
import { readAt } from '../../../../../src/makers/land/planet-sites/living/globe';
import { globeOf } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { quakeMapOf, volcanoesOf } from '../../../../../src/kinds/land/planet/living/ground/unrest';
import { quakes } from '../../../../../src/makers/shared/happenings/ground';
import type { BareSession } from '../../../../../src/session/index';
import { happeningsAsked } from '../../../../../src/ui/agent/subjects/happenings.dev';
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

it('a world that lives quakes along its plates, erupts at its volcanoes and tells both once its crust is made', () => {
  const { system, body, planet } = livingWorld();
  const clock = { now: 0n }, travel = { clock, obs: {}, target: body.id, stars: { system, scene: { frame: { id: 'one' } } }, ground: () => undefined }, session = { travel, address: '10/12/-14/-17/0', obs: {}, clock } as unknown as BareSession;
  const ask = (...words: string[]) => { const told = happeningsAsked(session, words); if (!told.ok) throw Error(told.error.says); return told.value as Record<string, never>; };
  expect(ask('kinds').missing).toEqual(['quakes and eruptions: the map of its crust is not made yet']);
  const crust = globeOf(planet, body.radius).crust!, vents = volcanoesOf(crust);
  expect(ask('kinds')).toMatchObject({ missing: [], kinds: expect.arrayContaining(['quake', 'eruption']) });
  expect(ask('next', 'quake')).toMatchObject({ kind: 'quake', unit: 'Mw' });
  expect(vents.map(v => v.place.map(x => x.toFixed(6)).join())).toContain((ask('next', 'eruption') as unknown as { onGround: number[] }).onGround.map(x => x.toFixed(6)).join());
  const law = quakes({ address: 'one', seed: 1, radiusM: body.radius }, quakeMapOf(crust));
  const areaM2 = 4 * Math.PI * body.radius ** 2, mean = Array.from({ length: 20_000 }, (_, k) => { const z = 1 - (2 * k + 1) / 20_000, a = 2.399963 * k, q = Math.sqrt(1 - z * z); return readAt(crust.quakes, crust.n, [q * Math.cos(a), q * Math.sin(a), z]); }).reduce((a, b) => a + b) / 20_000;
  const yearly = mean * areaM2 / 1e10, expected = 60, told = law.between({ from: 0n, to: steps(YEAR_S * expected / yearly), least: 5 });
  const list = told.happenings.filter(h => !h.parent && h.strength >= 5 && h.start >= 0n);
  expect(told.tooMany).toEqual([]);
  expect(Math.abs(list.length - expected)).toBeLessThan(5 * Math.sqrt(expected) + 0.1 * expected);
  const there = list.reduce((sum, h) => sum + smoothAt(crust.quakes, crust.n, h.onGround!, readAt), 0) / list.length;
  expect(there).toBeGreaterThan(1.5 * mean);
});
