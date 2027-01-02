import { expect, it } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { texelM } from '../../../../src/core/math/geometry/cube';
import { valueOf } from '../../names/value';
import type { FieldSite } from '../../../../src/search/field/site';
import { unit } from '../../../../src/core/math/vec';
import { globeOf } from '../../../../src/makers/land/planet-sites/living/ground/relief';
import { RIVER_STRIDE } from '../../../../src/makers/land/waters/rivers/inland';
import { facesFor } from '../../../../src/session/plug/faces';
import type { Plug } from '../../../../src/session/plug/contract';
import waters from '../../../../src/session/waters/plug';
import interiors from '../../../../src/makers/cosmos/interiors/plug';
import deep from '../../../../src/session/deep-field/plug';
import { systemAt } from '../../../../src/universe/births/face';
import climate from '../../../../src/session/world-fields/climate/plug';
import weather from '../../../../src/session/world-fields/weather/plug';
import { NONE } from '../../../../src/universe/common';
import type { Spot } from '../../../../src/universe/address/faces';
import { placeKey } from '../../../../src/universe/address/place-key';
import { makeSystem } from '../../../../src/universe/systems/make';
import type { Body } from '../../../../src/universe/systems/record';
import { steps } from '../../../../src/universe/time/clock';

const { system, body } = Array.from({ length: 40 }, (_, index) => makeSystem({
  seed: index + 1, mass: 1, age: 4.6, metals: 0, stars: 1, crowd: 8,
})).flatMap(system => system.bodies.filter(body => body.make === 'sea' && body.air > 0).map(body => ({ system, body })))[0]!;
const planetFor = (changed: Body): readonly Plug[] => {
  const datedSystem = { ...system, bodies: system.bodies.map(other => other.id === changed.id ? changed : other) };
  return [{
    id: 'seeded-planet', name: 'Seeded planet', ticket: 'test',
    gives: { births: { open: async () => ({
      of: async ({ moment }) => succeeded(valueOf(systemAt(system.spec, moment, { datedSystem }))),
    }) } },
  }, deep, interiors];
};
const planet = planetFor(body);
const reader: Plug = { id: 'shore-reader', name: 'Shore reader', ticket: 'test', reads: ['climate', 'weather', 'waters'] };
const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: body.id });

it('distinguishes a sterile water cycle from missing runoff data', async () => {
  const rock = { ...body, make: 'rock' as const, air: 0 };
  const take = facesFor([...planetFor(rock), climate, waters], { seed: 11, how: NONE })(waters);
  const asked = { address, moment: 0n };
  const oceans = valueOf(await take('waters'));
  const samples = valueOf(await oceans.of(asked));
  expect(samples.at({ direction: [1, 0, 0], cellM: 250 })).toMatchObject({
    ok: true, value: { surfacePresent: false },
  });
  expect(await samples.supply?.()).toEqual({
    ok: false, error: { kind: 'nothing-there', address, what: 'freshwater runoff in this sterile water cycle' },
  });
  expect(await waters.doctor({ ...asked, seed: 11, how: NONE }, take)).toMatchObject({ state: 'healthy' });
});

it('reports the absence of a water-bearing surface on giant planets', async () => {
  const giant = { ...body, make: 'giant' as const };
  const take = facesFor([...planetFor(giant), waters], { seed: 11, how: NONE })(reader);
  const oceans = valueOf(await take('waters'));
  expect(await oceans.of({ address, moment: 0n })).toEqual({
    ok: false, error: { kind: 'nothing-there', address, what: 'surface on which water can collect' },
  });
});

it('opens climate, weather and waters by the same seeded body address and date', async () => {
  const asked = { address, moment: steps(9000) };
  const take = facesFor([...planet, climate, weather, waters], { seed: 11, how: NONE })(reader);
  const air = await take('weather');
  const ocean = await take('waters');
  const seasons = await take('climate');
  expect(air.ok && ocean.ok && seasons.ok).toBe(true);
  if (!air.ok || !ocean.ok || !seasons.ok) return;
  const column = await air.value.of(asked);
  const water = await ocean.value.of(asked);
  const season = await seasons.value.of(asked);
  expect(column.ok && water.ok && season.ok).toBe(true);
  if (!column.ok || !water.ok || !season.ok) return;
  const spot: Spot = { direction: [1, 0, 0], cellM: 250 };
  expect(column.value.at(spot)).toMatchObject({ ok: true, value: { moment: asked.moment } });
  expect(season.value.at(spot)).toMatchObject({ ok: true, value: { kelvin: expect.any(Number) } });
  const at = water.value.at(spot);
  expect(at).toMatchObject({ ok: true, value: { wave: { significantHeightM: expect.any(Number) } } });
  if (!at.ok) return;
  const takeForWater = facesFor([...planet, climate, weather, waters], { seed: 11, how: NONE })(waters);
  const viaVerb = await waters.verbs[0]!.answer({
    ...asked, address: null, seed: 11, how: NONE, take: takeForWater,
    args: ['waves', address, '0', '0'], flags: { distance: '250' },
  });
  expect(viaVerb).toMatchObject({ ok: true, value: { address, momentTicks: String(asked.moment), wave: at.value.wave } });
  const supply = await waters.verbs[0]!.answer({
    ...asked, address: null, seed: 11, how: NONE, take: takeForWater,
    args: ['supply', address], flags: {},
  });
  expect(supply).toMatchObject({
    ok: true, value: { runoffM3Yr: expect.any(Number), afterUse: { ok: false, error: { kind: 'not-in-yet', face: 'changes' } } },
  });
  const why = await waters.verbs[0]!.answer({
    ...asked, seed: 11, how: NONE, take: takeForWater,
    args: ['why', address, '0', '0'], flags: { distance: '250' },
  });
  expect(why).toMatchObject({ ok: true, value: { cellM: spot.cellM, why: at.value.why, surfaceLevelM: at.value.surfaceLevelM } });
  const field = (await waters.fields.open()).find(field => field.id === 'planet.seaLevel')!;
  const sampler = valueOf(await field.from!(asked, takeForWater));
  const groundLevel = 12, cellM = texelM(body.radius, groundLevel);
  const found = valueOf(water.value.at({ ...spot, cellM }));
  expect(sampler({ body: () => body, point: { dir: spot.direction, groundLevel } } as FieldSite))
    .toBe(found.surfacePresent ? found.surfaceLevelM : null);
  expect(await waters.doctor({ ...asked, seed: 11, how: NONE }, takeForWater)).toMatchObject({ state: 'healthy' });
});

it('tracks one storm by address and clock across successive positions', async () => {
  const take = facesFor([...planet, climate, weather], { seed: 11, how: NONE })(weather);
  const tracked = await weather.verbs.find(verb => verb.name === 'storm')?.answer({
    args: [address, '45', '0'], flags: {}, moment: steps(9000), address: null, seed: 11, how: NONE, take,
  });
  expect(tracked).toMatchObject({
    ok: true, value: { id: expect.any(String), track: expect.arrayContaining([
      expect.objectContaining({ momentTicks: expect.any(String), centerDir: expect.any(Array), peakWindMS: expect.any(Number) }),
    ]) },
  });
});

it('reads routed rain through the water verb on a surveyed coastal river in the seeded world', async () => {
  const take = facesFor([...planet, climate, weather, waters], { seed: 11, how: NONE })(waters);
  const crust = valueOf(await valueOf(await take('crust')).of({ address, moment: steps(9000) }));
  const surface = crust.surface;
  if (!surface?.planet) expect.fail('Read the dated ground used by the water face.');
  const globe = globeOf(surface.planet, surface.radiusM);
  const reaches = globe.rivers;
  const mouths = Array.from({ length: reaches.length / RIVER_STRIDE }, (_, row) => row * RIVER_STRIDE)
    .filter(offset => reaches[offset + 7] === 0 && reaches[offset + 6]! > 10)
    .sort((a, b) => reaches[a + 8]! - reaches[b + 8]!);
  expect(mouths.length).toBeGreaterThan(0);
  const at = mouths[0]!;
  const [x, y, z] = unit([reaches[at]! + reaches[at + 3]!, reaches[at + 1]! + reaches[at + 4]!, reaches[at + 2]! + reaches[at + 5]!]);
  const latitude = Math.atan2(z, Math.hypot(x, y)) * 180 / Math.PI;
  const longitude = Math.atan2(y, x) * 180 / Math.PI;
  const viaVerb = await waters.verbs[0]!.answer({
    address, moment: steps(9000), seed: 11, how: NONE, take, system,
    args: ['runoff', body.id, String(latitude), String(longitude)], flags: { distance: '200000' },
  });
  expect(viaVerb).toMatchObject({ ok: true, value: { runoffM3S: expect.any(Number), longestTravelS: expect.any(Number) } });
}, 90_000);
