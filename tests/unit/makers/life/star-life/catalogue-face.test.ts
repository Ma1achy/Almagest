import { expect, it, vi } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { solveBodyEnvironment } from '../../../../../src/makers/cosmos/magnetism/face';
import { coolWorldThroughClimate, EARTH_LIKE_CLIMATE_IN } from '../../../../../src/makers/life/star-life/growth/climate';
import type { StarLifeNeighbour, StarLifeTree } from '../../../../../src/makers/life/star-life/gives';
import { NEIGHBOURS_NEEDED_PC, queryNearbyOrigins } from '../../../../../src/makers/life/star-life/growth/spread';
import plug from '../../../../../src/makers/life/star-life/plug';
import { facesFor } from '../../../../../src/session/plug/faces';
import type { Plug } from '../../../../../src/session/plug/contract';
import { galaxySeed } from '../../../../../src/universe/address';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';
import { catalogueAddress } from '../../../../../src/universe/catalogue/address';
import { emptyInventory } from '../../../../../src/universe/elements';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { bodyOf, type Body } from '../../../../../src/universe/systems/record';
import { steps, YEAR_S } from '../../../../../src/universe/time/clock';
import { SUN_HOST } from './sun-host';

const GALAXY = '10/273/448/247/0';
const ADDRESS = placeKey({ galaxy: GALAXY, star: [8, 12, 3, 0, 17], body: 'A' });
const CRADLE = placeKey({ galaxy: GALAXY, star: [8, 12, 3, 0, 18], body: 'A' });
const ENABLED = { imagined: 1, peoples: 0 };

function worldUnder(seed: number) {
  const system = makeSystem({ seed: 12, mass: 1, age: 4.6, metals: 0 });
  const star: Body = {
    ...bodyOf(system, 'A')!, seed, mass: SUN_HOST.massKg, radius: SUN_HOST.radiusM,
    temperature: SUN_HOST.temperatureK, day: SUN_HOST.rotationPeriodS, about: null, orbit: null,
  };
  const planet = bodyOf(system, 'AC2')!;
  const mix = planet.mix!;
  const quarry: Body = {
    ...planet, about: star.id, air: 9.2e6,
    mix: { ...mix, gases: { co2: 0.965 }, layers: { ...mix.layers, air: { ...emptyInventory(), C: 1e-5 } } },
  };
  return { ...system, bodies: [star, quarry], pairs: [] };
}

function visit(locations?: StarLifeTree, imagined = 1) {
  const system = worldUnder(12), cradle = worldUnder(13);
  const systemAt = (address: string) => {
    const place = placeParts(address);
    return place.ok && place.value.star?.[4] === 18 ? cradle : system;
  };
  const ages = vi.fn(async ({ address, moment }: { address: string; moment: bigint }) => succeeded({
    phase: 'living' as const, stage: 'main sequence', ageGyr: 4.6, born: null, changes: [],
    system: { ageGyr: 4.6, system: systemAt(address), moment, tracks: new Map(), water: { innerAu: 0, outerAu: 0 }, gone: new Map() },
  }));
  const magnetism = vi.fn(async ({ address, moment }: { address: string; moment: bigint }) => {
    const field = solveBodyEnvironment(systemAt(address), 'A', moment);
    if (!field.ok) throw Error(field.error.kind);
    return succeeded(field.value);
  });
  const clocks: Plug = { id: 'test-stars', name: 'Test stars', ticket: 'test-stars', gives: {
    ages: { open: async () => ({ of: ages }) },
    magnetism: { open: async () => ({ of: magnetism }) },
    ...locations && { 'star-tree': { open: async () => ({ of: async () => succeeded(locations) }) } },
  } };
  const how = { ...ENABLED, imagined };
  return { take: facesFor([plug, clocks], { seed: 1, how })(plug), ages, magnetism, how };
}

it('gives a named missing star-tree answer for a suitable star and keeps the face off by default', async () => {
  const { take } = visit();
  const enabled = await take('star-life');
  expect(enabled.ok).toBe(true);
  if (enabled.ok) expect(await enabled.value.of({ address: ADDRESS, moment: 0n })).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'star-tree' } });
  expect(await visit(undefined, 0).take('star-life')).toMatchObject({ ok: false, error: { kind: 'off', face: 'star-life' } });
});

it('answers a dated outbreak through the plug, forwards its line power, and dims the input to the climate law', async () => {
  const galaxy = catalogueAddress(GALAXY);
  if (!galaxy.ok) throw Error('Fixture galaxy address');
  const seed = galaxySeed(1, galaxy.value);
  const surveyDate = steps(9000 * YEAR_S);
  let origin;
  for (let x = -1000; x <= 1000 && !origin; x += 50) {
    const found = queryNearbyOrigins(seed, [x, 0, 0], surveyDate, ENABLED);
    if (found.ok) origin = found.value.find(one => one.born < surveyDate - steps(5000 * YEAR_S));
  }
  expect(origin).toBeDefined();
  const cradle: StarLifeNeighbour = { address: CRADLE, atPc: origin!.at, gasPerCm3: 0.1 };
  const [x, y, z] = origin!.at;
  const star: StarLifeNeighbour = { address: ADDRESS, atPc: [x + 0.25, y, z], gasPerCm3: 0.1 };
  const within = vi.fn(() => succeeded([star, cradle]));
  const locate = vi.fn(() => succeeded(star));
  const { take, how, magnetism } = visit({
    near: () => [], starsPerPc3: () => succeeded(0),
    starLife: { locate, within },
  });
  expect(placeParts(ADDRESS).ok).toBe(true);
  const inspect = plug.verbs[0]!.answer;
  const options = { args: ['inspect', ADDRESS], flags: {}, seed: 1, how, address: null, take };
  const before = await inspect({ ...options, moment: origin!.born - steps(1) });
  const later = await inspect({ ...options, moment: surveyDate });
  expect(before).toMatchObject({ ok: true, value: { stage: 'none', coverMean: 0 } });
  expect(later).toMatchObject({ ok: true, value: {
    moment: surveyDate, origin: { originSeed: origin!.seed, fromStarSeed: 13, stepsFromOrigin: 1 }, arc: { petrovaWavelengthM: expect.any(Number) },
    sourceWorld: { id: 'AC2' },
  } });
  expect(locate).toHaveBeenCalledWith(ADDRESS);
  expect(within).toHaveBeenCalledWith(star.atPc, NEIGHBOURS_NEEDED_PC);
  expect(magnetism).toHaveBeenCalledWith({ address: ADDRESS, moment: surveyDate });
  expect(magnetism).toHaveBeenCalledWith({ address: CRADLE, moment: surveyDate });
  const life = await take('star-life');
  if (!life.ok) throw Error(life.error.kind);
  const face = await life.value.of({ address: ADDRESS, moment: surveyDate });
  if (!face.ok) throw Error(face.error.kind);
  expect(face.value.arc.petrovaPowerOutW).toBeGreaterThan(0);
  const [field] = await plug.fields.open();
  const sample = await field!.from({ address: ADDRESS, moment: surveyDate }, take);
  if (!sample.ok) throw Error(sample.error.kind);
  expect(sample.value({ point: {} })).toBe(100 * face.value.coverMean);
  expect(sample.value({ point: { dir: [1, 0, 0] } })).toBe(100 * face.value.coverAt([1, 0, 0]));
  const cooled = coolWorldThroughClimate(EARTH_LIKE_CLIMATE_IN, face.value);
  expect(cooled.dimmedFluxWm2).toBeLessThan(cooled.unshadedFluxWm2);
  expect(cooled.meanTemperatureDropK).toBeGreaterThan(0);
});
