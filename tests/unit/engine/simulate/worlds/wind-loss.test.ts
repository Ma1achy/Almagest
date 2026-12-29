import { expect, it } from 'vitest';
import { airLossToWind, solveBodyEnvironment, solveField, worldBubbleOf } from '../../../../../src/makers/cosmos/magnetism/face';
import { SOLAR_SYSTEM_PRESETS, solveInside } from '../../../../../src/makers/cosmos/interiors/face';
import { noStellarWind } from '../../../../../src/makers/cosmos/magnetism/wind';
import { len, sub } from '../../../../../src/core/math/vec';
import { irradianceWm2 } from '../../../../../src/core/physics/light/stellar';
import { luminosity, stars } from '../../../../../src/universe/systems/record';
import { places } from '../../../../../src/universe/systems/orbits/orbit';
import { YEAR_S, YEAR_STEPS } from '../../../../../src/universe/time/clock';
import { makeSystem } from '../../../../../src/universe/systems/make';

it('keeps wind loss non-negative in the seeded system 713', () => {
  for (const stars of [1, 2, 3, 4, 5, 6]) {
    const system = makeSystem({ seed: 713, mass: 1, age: 4.6, metals: 0, stars });
    const planets = system.bodies.filter(body => body.kind === 'planet' || body.kind === 'moon');
    for (const body of planets) {
      const environment = solveBodyEnvironment(system, body.id);
      expect(environment.ok && environment.value.kind, body.id).toBe('world');
      if (!environment.ok || environment.value.kind !== 'world') continue;
      const { wind, loss } = environment.value;
      expect(wind.protonDensityCm3, body.id).toBeGreaterThanOrEqual(0);
      expect(loss.windSputteringKgS, body.id).toBeGreaterThanOrEqual(0);
      expect(loss.totalLossKgS, body.id).toBeGreaterThanOrEqual(0);
      expect(loss.cumulativeLostKg, body.id).toBeGreaterThanOrEqual(0);
    }
  }
});

it('reports the requested body when it is missing', () => {
  const system = makeSystem({ seed: 713, mass: 1, age: 4.6, metals: 0, stars: 2 });
  expect(solveBodyEnvironment(system, 'missing')).toEqual({
    ok: false,
    error: { kind: 'unknown-body', bodyId: 'missing' },
  });
});

it('uses the recorded air for auroral emission on a rocky world', () => {
  const system = makeSystem({ seed: 713, mass: 1, age: 4.6, metals: 0, stars: 2 });
  const body = system.bodies.find(body => body.kind === 'planet' && body.mix);
  expect(body).toBeDefined();
  if (!body?.mix) return;
  const changed = { ...body, make: 'rock' as const, mix: { ...body.mix, gases: { o2: 0.21, co2: 0.0004 } } };
  const sample = (world: typeof changed) => solveBodyEnvironment({
    ...system,
    bodies: system.bodies.map(candidate => candidate.id === world.id ? world : candidate),
  }, world.id);
  const nitrogen = sample(changed);
  const carbonDioxide = sample({ ...changed, mix: { ...changed.mix, gases: { o2: 0, co2: 0.98 } } });
  expect(nitrogen).toMatchObject({ ok: true, value: { oval: { airSpecies: 'air' } } });
  expect(carbonDioxide).toMatchObject({ ok: true, value: { oval: { airSpecies: 'carbon dioxide' } } });
});

it('has no wind-driven or XUV escape without a luminous star', () => {
  const made = makeSystem({ seed: 713, mass: 1, age: 4.6, metals: 0, stars: 2 });
  const body = made.bodies.find(body => body.kind === 'planet' && body.air > 0);
  expect(body).toBeDefined();
  if (!body) return;
  const system = { ...made, bodies: made.bodies.map(item => item.kind === 'star' ? { ...item, temperature: 0 } : item) };
  const environment = solveBodyEnvironment(system, body.id);
  expect(environment).toMatchObject({
    ok: true,
    value: {
      wind: { speedKmS: 0, protonDensityCm3: 0 },
      loss: { xuvLossKgS: 0, totalLossKgS: 0, cumulativeLostKg: 0, cumulativeLostPa: 0 },
    },
  });
});

it('rejects negative incident energy before computing escape', () => {
  expect(solveInside({ ...SOLAR_SYSTEM_PRESETS.earth!, insolationWm2: -1 })).toEqual({
    ok: false, error: { kind: 'negative-insolation', insolationWm2: -1 },
  });
});

it('integrates the same XUV loss reported by the instantaneous escape rate', () => {
  const earth = SOLAR_SYSTEM_PRESETS.earth!;
  const atAge = (ageGyr: number) => {
    const input = { ...earth, ageGyr };
    const field = solveField(input);
    expect(field.ok).toBe(true);
    if (!field.ok) return;
    const bubble = worldBubbleOf(field.value, noStellarWind);
    return airLossToWind(input, field.value, noStellarWind, bubble);
  };
  const ageGyr = earth.ageGyr, halfIntervalGyr = 1e-4;
  const before = atAge(ageGyr - halfIntervalGyr);
  const now = atAge(ageGyr);
  const after = atAge(ageGyr + halfIntervalGyr);
  expect(atAge(0)?.cumulativeLostKg).toBe(0);
  expect(before && now && after).toBeTruthy();
  if (!before || !now || !after) return;
  const rateKgS = (after.cumulativeLostKg - before.cumulativeLostKg) / (2 * halfIntervalGyr * 1e9 * YEAR_S);
  expect(rateKgS / now.xuvLossKgS).toBeCloseTo(1, 5);
});

it('reads incident radiation from both stars of seed 713 at their actual distances', () => {
  const system = makeSystem({ seed: 713, mass: 1, age: 4.6, metals: 0, stars: 2 });
  const suns = stars(system).filter(star => star.temperature > 0);
  expect(suns).toHaveLength(2);
  const body = system.bodies.find(world => world.kind === 'planet');
  expect(body).toBeDefined();
  if (!body) return;
  const read = (moment: bigint) => {
    const position = places(system, moment);
    const at = position.get(body.id)!;
    const expected = suns.reduce((sum, star) => {
      const distanceM = len(sub(at, position.get(star.id)!));
      return sum + irradianceWm2(luminosity(star), distanceM);
    }, 0);
    const answer = solveBodyEnvironment(system, body.id, moment);
    expect(answer).toMatchObject({ ok: true, value: { kind: 'world', insolationWm2: expected } });
  };
  read(0n);
  read(YEAR_STEPS);
});
