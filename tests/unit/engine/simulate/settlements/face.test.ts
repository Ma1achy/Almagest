import { expect, it, vi } from 'vitest';
import { inWordsOf } from '../../../names/stand-in';
import { failed, succeeded } from '../../../../../src/core/result';
import { runSettlementsVerb } from '../../../../../src/engine/simulate/settlements/verb';
import { routedRegions, worldRoutes } from '../../../../../src/engine/simulate/settlements/world/routes';
import { buildTownAt } from '../../../../../src/makers/built/settlements/town';
import settlementPlug from '../../../../../src/makers/built/settlements/plug';
import networkPlug from '../../../../../src/makers/built/networks/plug';
import { LAND_USE_CODE } from '../../../../../src/makers/built/settlements/siting/sites';
import { gridPointOf } from '../../../../../src/makers/built/settlements/siting/terrain';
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
  const counts = new Map<string, { field: string; op: 'set'; value: string; since: string }>();
  const reliefAt = vi.fn((spot: Spot) => succeeded(onLand(spot) ? 25 : -25));
  const readers = inWordsOf({
    changes: (address: string) => ({ version: counts.size, records: counts.has(address) ? [counts.get(address)!] : [] }),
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
    crust: () => ({}),
    interior: () => ({ heat: { surfaceFluxWm2: 0.087 } }),
    ground: () => ({ radiusM: body.radius, reliefAt, at: (spot: Spot) => succeeded({ reliefM: onLand(spot) ? 25 : -25, figureRiseM: 0 }) }),
    waters: () => ({ at: (spot: Spot) => succeeded(!onLand(spot) ? { surfacePresent: true, bodyKind: 'sea', liquid: 'water', depthM: 25 }
      : polar || oreBank(spot) > 0.4 ? { surfacePresent: true, bodyKind: 'river', liquid: 'water' }
        : { surfacePresent: false, bodyKind: 'none', liquid: null }) }),
    ways: () => ({ between: way }),
    climate: () => ({ at: () => succeeded({ annualMeanKelvin: 287, annualRainMYr: 1 }) }),
  });
  const dates: bigint[] = [];
  const take = vi.fn(async (name: FaceName) => {
    if (name === 'native-peoples') return succeeded(await settlementPlug.gives['native-peoples'].open(take as unknown as Take, universe));
    const reader = readers[name as keyof typeof readers];
    return reader ? succeeded({ of: async ({ address, moment }: PlaceAsked) => {
      if (name === 'life') dates.push(moment);
      return succeeded(reader(address));
    } })
      : failed({ kind: 'not-in-yet', face: name, asker: 'fixture' });
  });
  return { take: take as unknown as Take, way, dates, counts, reliefAt };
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
  const { take, dates, counts } = fixture(false, succeeded([
    { speciesId: 'second', since: 70n }, { speciesId: 'first', since: 50n }, { speciesId: 'future', since: 300n },
  ]));
  const native = await settlementPlug.gives['native-peoples'].open(take, universe);
  const asked = { address, moment: 200n };
  expect(await native.of(asked)).toMatchObject({ ok: true, value: { originMoment: 50n } });
  expect(dates).toEqual([200n, 50n]);
  expect(await native.of({ address, moment: 100n })).toMatchObject({ ok: true, value: { originMoment: 50n } });
  expect(dates).toEqual([200n, 50n, 100n]);
  counts.set(address, { field: '@life-web.extinct', op: 'set', value: 'other', since: '20' });
  expect(await native.of(asked)).toMatchObject({ ok: true });
  expect(dates).toEqual([200n, 50n, 100n, 200n, 50n]);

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
  const { take, way, counts, reliefAt } = fixture();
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
  expect(reliefAt).toHaveBeenCalled();
  const earlier = await ask(before);
  const town = earlier.regions.flatMap(region => region.settlements.sites)
    .find(site => site.isMining && site.suitability.water > 0.5 && site.populationCount > 0);
  expect(town).toBeDefined();
  expect(town!.populationCount + town!.ruralPopulationCount).toBeLessThanOrEqual(town!.localFoodCapacityHeads);
  const street = runSettlementsVerb({ action: 'town', address: town!.address }, earlier);
  expect(street).toMatchObject({ ok: true, data: { heads: town!.populationCount, moment: String(before),
    plan: { streets: expect.arrayContaining([expect.objectContaining({ points: expect.any(Array) })]) } } });
  expect(earlier.regions[0]!.grid).toBe(later.regions[0]!.grid);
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
  const last = await ask(later.regions[0]!.settlements.beforeAbandonment!.moment);
  const connected = last.regions.flatMap(region => region.settlements.sites).find(site => site.approaches?.length)!;
  const ruins = later.regions.flatMap(region => region.settlements.ruins);
  const former = ruins.find(ruin => ruin.address === connected.address)!.formerSite;
  const regionAfter = later.regions.find(region => region.settlements.ruins.some(ruin => ruin.formerSite === former))!;
  const regionBefore = last.regions.find(region => region.settlements.sites.includes(connected))!;
  expect(regionAfter.town(former)).toEqual(regionBefore.town(connected));
  expect(ruins.find(ruin => ruin.address === connected.address)!.formerSite.approaches).toEqual(connected.approaches);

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
    heads: 0, roads: [], streets: 0, localFoodCapacityHeads: 0, moment: String(after), waterDistanceM: expect.any(Number),
    formerTown: { footprintM2: expect.any(Number), streets: expect.any(Number) },
    remainingBuildings: { kind: 'part-not-in-yet' },
  } } });
  const withNetworks = (async (face: FaceName) => face === 'networks' ? succeeded(networks) : withPeople(face)) as Take;
  expect(await networkPlug.verbs[0]!.answer({ ...verb, take: withNetworks })).toMatchObject({
    ok: true, value: { data: { towns: 0 }, missingOrbit: { kind: 'not-in-yet', face: 'works' } },
  });
  const second = await networks.of({ address, moment: after });
  if (!first.ok || !second.ok) throw new Error('Expected dated network readings');
  expect(first.value.vehicleWorks?.()).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  const workshops = await first.value.workshops!();
  expect(workshops).toEqual(expect.arrayContaining([expect.objectContaining({
    workers: expect.any(Number), loadBasis: 'network design', centreM: expect.any(Array), supply: expect.objectContaining({ ok: true }),
  })]));
  const plot = workshops[0]!;
  expect(plot.stock).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  const change = vi.fn(async (address: string, field: string, value: string) => {
    counts.set(address, { op: 'set', field, value, since: String(before) });
    return succeeded(undefined);
  });
  const stock = (items: string) => networkPlug.verbs[0]!.answer({ ...verb, take: withNetworks, moment: before,
    args: ['stock', plot.address, items], visit: { change } as never });
  expect(await stock('ore -5')).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  expect(await stock('ore 5.75,iron 2')).toMatchObject({ ok: true });
  expect(change).toHaveBeenCalledExactlyOnceWith(plot.address, '@infrastructure.stock', 'ore 5.75,iron 2');
  expect((await first.value.workshops!())[0]!.stock).toEqual(succeeded([{ material: 'ore', massKg: 5.75 }, { material: 'iron', massKg: 2 }]));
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

it('skips overland way searches across sea barriers while routing connected settlements', async () => {
  const { take, way } = fixture(true);
  const peoples = await settlementPlug.gives.peoples.open(take, universe);
  const moment = momentAtElapsedYears(0n, 2400);
  const reading = await peoples.of({ address, moment });
  if (!reading.ok) throw new Error(reading.error.kind);
  const world = await reading.value.world!();
  if (!world.ok) throw new Error(world.error.kind);
  const region = world.value.regions[0]!;
  const { size } = region.grid;
  const isSea = new Uint8Array(size * size);
  const mid = size >> 1;
  for (let y = 0; y < size; y++) {
    isSea[y * size + mid] = 1;
    isSea[y * size + mid + 1] = 1;
  }
  const grid = { ...region.grid, isSea };
  const baseSite = region.settlements.sites[0]!;
  const cellOf = (x: number, y: number) => y * size + x;
  const siteAt = (index: number, x: number, y: number) => {
    const cellIndex = cellOf(x, y);
    return { ...baseSite, index, rank: index + 1, foundedYear: index * 10, address: `${region.regionAddress}/settlement/${index}`,
      cellIndex, centre: gridPointOf(grid, cellIndex), isHarbour: false };
  };
  const sites = [siteAt(0, 4, mid), siteAt(1, 8, mid), siteAt(2, size - 5, mid)];
  way.mockClear();
  const routed = await worldRoutes(take, { address, moment }, {
    ...world.value,
    regions: [{ ...region, grid, settlements: { ...region.settlements, sites } }],
  });
  const result = routed.regions[0]!.routes;
  expect(result.routes.length).toBe(1);
  const connected = routed.regions[0]!;
  const townSite = connected.settlements.sites[0]!;
  expect(townSite.approaches).toEqual([result.routes[0]!.points]);
  const drawn = buildTownAt(townSite, connected.grid, routed.record, routed.snapshot, moment);
  const planned = connected.town(townSite);
  expect(drawn.streets[0]!.points).toEqual(planned.streets[0]!.points);
  expect(drawn.plots.map(plot => plot.building.footprint)).toEqual(planned.plots.map(plot => plot.building.footprint));
  expect(result.missing.some(item => item.why === 'no continuous land between these settlements')).toBe(true);
  expect(way).toHaveBeenCalledTimes(1);
});

it('reuses the routed world across repeated peoples reads at the same date and invalidates on saved changes', async () => {
  const { take, way, counts } = fixture(true);
  const peoples = await settlementPlug.gives.peoples.open(take, universe);
  const moment = momentAtElapsedYears(0n, 2400);
  const first = await peoples.of({ address, moment });
  if (!first.ok) throw new Error(first.error.kind);
  const firstWorld = await first.value.world!();
  if (!firstWorld.ok) throw new Error(firstWorld.error.kind);
  const region = firstWorld.value.regions.find(region => region.settlements.sites.length)!;
  const site = region.settlements.sites[0]!;
  const reading = await first.value.town!(site.address);
  if (!reading.ok) throw new Error(reading.error.kind);
  expect(reading.value.town).toBe(region.town(site));
  expect(reading.value.builtAt(0)).toBe(momentAtElapsedYears(first.value.people.originMoment, reading.value.town.foundedYear));
  expect(await first.value.town!(site.address + '-missing')).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
  const groundReads = () => vi.mocked(take).mock.calls.filter(([name]) => name === 'ground').length;
  const groundAfterFirst = groundReads();
  expect(groundAfterFirst).toBeGreaterThan(0);
  const callsAfterFirst = way.mock.calls.length;
  expect(callsAfterFirst).toBeGreaterThan(0);

  const second = await peoples.of({ address, moment });
  if (!second.ok) throw new Error(second.error.kind);
  const secondWorld = await second.value.world!();
  if (!secondWorld.ok) throw new Error(secondWorld.error.kind);
  expect(secondWorld.value).toBe(firstWorld.value);
  expect(groundReads()).toBe(groundAfterFirst);
  expect(way.mock.calls.length).toBe(callsAfterFirst);

  counts.set(address, { op: 'set', field: '@settlements.note', value: 'updated', since: String(moment) });
  const third = await peoples.of({ address, moment });
  if (!third.ok) throw new Error(third.error.kind);
  const thirdWorld = await third.value.world!();
  if (!thirdWorld.ok) throw new Error(thirdWorld.error.kind);
  expect(thirdWorld.value).not.toBe(firstWorld.value);
  expect(groundReads()).toBeGreaterThan(groundAfterFirst);
  expect(way.mock.calls.length).toBeGreaterThan(callsAfterFirst);
});

it('surveys routes for the requested town region before visiting the other regions', async () => {
  const { take, way } = fixture(true);
  const peoples = await settlementPlug.gives.peoples.open(take, universe);
  const moment = momentAtElapsedYears(0n, 2400);
  const reading = await peoples.of({ address, moment });
  if (!reading.ok) expect.fail(reading.error.kind);
  const partial = await reading.value.world!({});
  if (!partial.ok) expect.fail(partial.error.kind);
  const region = partial.value.regions.find(region => region.settlements.sites.length)!;
  const site = region.settlements.sites[0]!;
  const localRoutes = way.mock.calls.length;
  expect(localRoutes).toBeGreaterThan(0);
  expect(await reading.value.town!(site.address)).toMatchObject({ ok: true, value: { town: region.town(site) } });
  expect(way.mock.calls.length).toBe(localRoutes);
  const full = await reading.value.world!();
  if (!full.ok) expect.fail(full.error.kind);
  expect(full.value.regions.find(candidate => candidate.index === region.index)).toBe(region);

  const [x, y, z] = region.centreDir;
  const distant = { ...region, centreDir: [-x, -y, -z] as const, index: -1 };
  const visit = routedRegions(take, { address, moment }, { ...full.value, regions: [region, distant] });
  way.mockClear();
  const first = await visit(region);
  expect(first.regions[1]).toBe(distant);
  const count = way.mock.calls.length;
  expect(count).toBeGreaterThan(0);
  const both = await visit();
  expect(way.mock.calls.length).toBeGreaterThan(count);
  expect(both.regions[0]).toBe(first.regions[0]);
});
