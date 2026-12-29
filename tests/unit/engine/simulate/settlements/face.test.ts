import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import settlementPlug from '../../../../../src/makers/built/settlements/plug';
import networkPlug from '../../../../../src/makers/built/networks/plug';
import { LAND_USE_CODE } from '../../../../../src/makers/built/settlements/siting/sites';
import { momentAtElapsedYears } from '../../../../../src/makers/built/settlements/units';
import type { WayBetween } from '../../../../../src/makers/built/ways/gives';
import type { LifeEvolution } from '../../../../../src/makers/life/biospheres/gives';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';
import type { FaceName, PlaceAsked, Spot, Take } from '../../../../../src/universe/address/faces';
import { NONE, carried } from '../../../../../src/universe/common';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { EARTH_KG, EARTH_M } from '../../../../../src/universe/systems/record';

const how = { ...NONE, peoples: 1 };
const universe = { seed: 101, how };
const systems = Array.from({ length: 8 }, (_, i) => makeSystem({ seed: i + 11, mass: 1, age: 4.6, metals: 0 }));
const carriedWorld = systems.flatMap(system => system.bodies.map(body => ({ system, body })))
  .find(({ system, body }) => body.kind === 'planet' && Boolean(body.orbit) && carried(system, body, 'peoples', how) !== null);
if (!carriedWorld) throw new Error('Expected a seeded world selected for peoples');
const { system: born, body: chosen } = carriedWorld;
const body = { ...chosen, warmth: 287, air: 101_325, radius: EARTH_M, mass: EARTH_KG, make: 'rock' as const };
const system = { ...born, bodies: born.bodies.map(item => item === chosen ? body : item) };
const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: body.id });

function fixture(polar = false, toolUsers: LifeEvolution['toolUsers'] = succeeded([{ speciesId: 'test-tool-user', since: 0n }])) {
  const way = vi.fn(async ({ from, to }: WayBetween) => succeeded({
    worldAddress: address, totalDistanceM: 1200, knots: [{ dir: from, surfaceHeightM: 21 }, { dir: to, surfaceHeightM: 32 }],
  }));
  const onLand = (spot: Spot) => !polar || spot.direction[2] > 0.9999;
  const oreBank = ({ direction: [x, y, z] }: Spot) => Math.sin(9000 * x + 7000 * y + 4000 * z);
  const readers = {
    changes: () => ({ records: [] }),
    ages: () => ({ ageGyr: born.spec.age, body, system: { system } }),
    life: () => ({
      evolution: { stage: 'complex', why: 'known complex life', complexLifeSince: 0n, toolUsers },
      history: () => succeeded({ complexLifeSince: 0n, woodShare: 0.65, fossilFuelJ: 4.2e22, rainMYr: 1 }),
      web: () => succeeded({ cover: { share: 0.65 } }),
    }),
    minerals: () => ({
      reserves: () => succeeded({ waterShare: 0.65, arableShare: 0.35, oreRichness: 0.8, uraniumKg: 7.9e9, reliefM: 840 }),
      profile: { airSea: { gases: { o2: 0.21 } } },
      at: (spot: Spot) => succeeded({ ores: { gradeShare: oreBank(spot) > 0.7 ? 0.9 : 0 }, soil: { fertility: 0.85 } }),
    }),
    interior: () => ({ heat: { surfaceFluxWm2: 0.087 } }),
    ground: () => ({ radiusM: body.radius, at: (spot: Spot) => succeeded({ heightM: onLand(spot) ? 25 : -25 }) }),
    waters: () => ({ at: (spot: Spot) => succeeded(!onLand(spot) ? { surfacePresent: true, bodyKind: 'sea', liquid: 'water' }
      : polar || oreBank(spot) > 0.4 ? { surfacePresent: true, bodyKind: 'river', liquid: 'water' }
        : { surfacePresent: false, bodyKind: 'none', liquid: null }) }),
    ways: () => ({ between: way }),
    climate: () => ({ at: () => succeeded({ annualMeanKelvin: 287, annualRainMYr: 1 }) }),
  };
  const dates: bigint[] = [];
  const take = vi.fn(async (name: FaceName) => {
    if (name === 'native-peoples') return succeeded(await settlementPlug.gives['native-peoples'].open(take as unknown as Take, universe));
    const reader = readers[name as keyof typeof readers];
    return reader ? succeeded({ of: async ({ moment }: PlaceAsked) => {
      if (name === 'life') dates.push(moment);
      return succeeded(reader());
    } })
      : failed({ kind: 'not-in-yet', face: name, asker: 'fixture' });
  });
  return { take: take as unknown as Take, way, dates };
}

it('leaves a place empty before complex life and preserves a missing provider reason', async () => {
  const { take } = fixture();
  const peoples = await settlementPlug.gives['native-peoples'].open(take, universe);
  expect(await peoples.of({ address, moment: -1n })).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
  expect(vi.mocked(take).mock.calls.flat()).toEqual(['ages', 'life']);

  const missing = failed({ kind: 'part-not-in-yet', what: 'the dated life web' });
  const withoutLife = (async (name: FaceName) => name === 'life' ? succeeded({ of: async () => missing }) : take(name)) as Take;
  const missingReader = await settlementPlug.gives['native-peoples'].open(withoutLife, universe);
  expect(await missingReader.of({ address, moment: 1n })).toEqual(missing);
});

it('explains an airless native habitat without asking the life web', async () => {
  const { take } = fixture();
  const withoutAir = (async (name: FaceName) => {
    if (name === 'ages') return succeeded({ of: async () => succeeded({ body: { ...body, air: 0 }, system: { system } }) });
    if (name === 'native-peoples') return succeeded(await settlementPlug.gives['native-peoples'].open(withoutAir, universe));
    return take(name);
  }) as Take;
  const answer = await settlementPlug.verbs[0]!.answer({
    ...universe, address: null, flags: { address }, moment: 0n, args: ['native'], take: withoutAir,
  });
  expect(answer).toEqual(failed({ kind: 'nothing-there', address, what: 'air for native peoples on this surface' }));
  expect(take).not.toHaveBeenCalled();
  const populations = await settlementPlug.gives.peoples.open(withoutAir, universe);
  expect(await populations.of({ address, moment: 0n })).toEqual(failed({
    kind: 'nothing-there', address, what: 'air pressure that can support settlements',
  }));
  expect(take).not.toHaveBeenCalled();
  const imagined = await settlementPlug.gives.peoples.open(withoutAir, { ...universe, how: { ...how, imagined: 1 } });
  expect(await imagined.of({ address, moment: 0n })).toMatchObject({
    ok: false, error: { kind: 'not-in-yet', face: 'civilisations' },
  });
});

it('does not use the arrival of complex life as a date for the first tools', async () => {
  const missing = failed({ kind: 'part-not-in-yet', what: 'dated tool-using lineages in the life web' } as const);
  const { take } = fixture(false, missing);
  const native = await settlementPlug.gives['native-peoples'].open(take, universe);
  expect(await native.of({ address, moment: 100n })).toEqual(missing);
  expect(vi.mocked(take).mock.calls.flat()).toEqual(['ages', 'life']);
});

it('reads supplies at the earliest known tool-using lineage and keeps a failed origin visible', async () => {
  const { take, dates } = fixture(false, succeeded([
    { speciesId: 'second', since: 70n }, { speciesId: 'first', since: 50n }, { speciesId: 'future', since: 300n },
  ]));
  const native = await settlementPlug.gives['native-peoples'].open(take, universe);
  const asked = { address, moment: 200n };
  expect(await native.of(asked)).toMatchObject({ ok: true, value: { originMoment: 50n } });
  expect(dates).toEqual([200n, 50n]);

  const knownAges = await take('ages');
  if (!knownAges.ok) expect.fail(knownAges.error.kind);
  const datedAges = { of: async (place: PlaceAsked) => place.moment === 50n
    ? failed({ kind: 'nothing-there', address, what: 'dated host star' } as const)
    : knownAges.value.of(place) };
  const missingOrigin = (async (name: FaceName) => name === 'ages' ? succeeded(datedAges) : take(name)) as Take;
  const cannotReadOrigin = await settlementPlug.gives['native-peoples'].open(missingOrigin, universe);
  expect(await cannotReadOrigin.of(asked)).toMatchObject({
    ok: false, error: { kind: 'outside-law', law: 'native origin', says: expect.stringContaining('dated host star') },
  });
});

it('reads the same ore and water settlement as a ruin two thousand years later', async () => {
  const { take, way } = fixture();
  const peopleFace = await settlementPlug.gives.peoples.open(take, universe);
  const ask = async (moment: bigint) => {
    const answer = await peopleFace.of({ address, moment });
    if (!answer.ok) throw new Error(JSON.stringify(answer.error));
    const world = await answer.value.world!();
    if (!world.ok) throw new Error(JSON.stringify(world.error));
    return world.value;
  };
  const origin = await peopleFace.of({ address, moment: 0n });
  if (!origin.ok) throw new Error(JSON.stringify(origin.error));
  const lastYear = origin.value.people.fall.years - 1;
  const before = momentAtElapsedYears(0n, lastYear);
  const after = momentAtElapsedYears(0n, lastYear + 2000);
  const later = await ask(after);
  const earlier = await ask(before);
  const town = earlier.regions.flatMap(region => region.settlements.sites)
    .find(site => site.isMining && site.suitability.water > 0.5 && site.populationCount > 0);
  expect(town).toBeDefined();
  expect(placeParts(town!.address)).toMatchObject({ ok: true, value: { body: body.id, thing: expect.stringContaining('settlement/') } });
  expect(earlier.regions.some(region => region.settlements.landUseByCell.includes(LAND_USE_CODE.arable))).toBe(true);
  expect(later.regions.flatMap(region => region.settlements.ruins)).toContainEqual(expect.objectContaining({
    address: town!.address, centre: town!.centre, foundedYear: town!.foundedYear, abandonedYear: lastYear + 1,
  }));
  expect(later.regions.flatMap(region => region.settlements.sites)).toHaveLength(0);
  expect(later.regions.some(region => region.settlements.landUseByCell.includes(LAND_USE_CODE.arable))).toBe(false);
  expect(way).toHaveBeenCalledWith(expect.objectContaining({ layer: 'ground' }));
  expect(earlier.regions.flatMap(region => region.routes.routes).length).toBeGreaterThan(0);
  expect(earlier.regions.flatMap(region => region.routes.routes)[0]!.waySurvey).toMatchObject({
    worldAddress: address, totalDistanceM: 1200, knots: [{ surfaceHeightM: 21 }, { surfaceHeightM: 32 }],
  });
  expect(later.regions.flatMap(region => region.routes.routes)).toHaveLength(0);

  const withPeople = (async (face: FaceName) => face === 'peoples' ? succeeded(peopleFace) : take(face)) as Take;
  const networks = await networkPlug.gives.networks.open(withPeople, universe);
  const first = await networks.of({ address, moment: before });
  const verb = { ...universe, flags: { address }, address: null, moment: after, args: ['summary'], take: withPeople };
  expect(await settlementPlug.verbs[0]!.answer(verb)).toMatchObject({
    ok: true, value: { data: { ruins: expect.any(Number), settlements: 0, elapsedYears: lastYear + 2000 } },
  });
  const ruinedTown = await settlementPlug.verbs[0]!.answer({ ...verb, args: ['town', town!.address] });
  expect(ruinedTown).toMatchObject({ ok: true, value: { data: {
    address: town!.address, status: 'ruins', yearsAbandoned: 1999,
    formerTown: { footprintM2: expect.any(Number) },
    remainingBuildings: { kind: 'part-not-in-yet' },
  } } });
  const withNetworks = (async (face: FaceName) => face === 'networks' ? succeeded(networks) : withPeople(face)) as Take;
  expect(await networkPlug.verbs[0]!.answer({ ...verb, take: withNetworks })).toMatchObject({
    ok: true, value: { data: { towns: 0 }, missingOrbit: { kind: 'not-in-yet', face: 'works' } },
  });
  const second = await networks.of({ address, moment: after });
  if (!first.ok || !second.ok) throw new Error('Expected dated network readings');
  expect(first.value.infrastructure?.('ground')).toMatchObject({ ok: true, value: { systemAddress: placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] }), worldCiv: { snapshot: { moment: before } } } });
  expect(second.value.infrastructure?.('ground')).toMatchObject({ ok: true, value: { worldCiv: { snapshot: { moment: after } } } });
  expect(second.value.infrastructure?.('orbit')).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'works' } });
});

it('finds a fertile polar region when the remaining sampled ground is ocean', async () => {
  const { take } = fixture(true);
  const peoples = await settlementPlug.gives.peoples.open(take, universe);
  const place = { address, moment: momentAtElapsedYears(0n, 2400) };
  const reading = await peoples.of(place);
  if (!reading.ok) throw new Error(reading.error.kind);
  const world = await reading.value.world!();
  if (!world.ok) throw new Error(world.error.kind);
  expect(world.value.regions.map(region => region.centreDir)).toEqual([[0, 0, 1]]);
  expect(world.value.regions[0]!.settlements.sites.length).toBeGreaterThan(0);
});
