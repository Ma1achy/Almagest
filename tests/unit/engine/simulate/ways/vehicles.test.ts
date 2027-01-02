import { expect, it } from 'vitest';
import { succeeded, failed } from '../../../../../src/core/result';
import type { Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import type { Stuff } from '../../../../../src/core/physics/matter/substances/tables/numbers';
import type { Face, Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { steps } from '../../../../../src/universe/time/clock';
import { NONE } from '../../../../../src/universe/common';
import type { WeatherSample } from '../../../../../src/makers/land/weather/sky/column';
import type { Peoples } from '../../../../../src/makers/built/settlements/gives';
import type { Substances } from '../../../../../src/session/substances/gives';
import type { Weather } from '../../../../../src/makers/land/weather/gives';
import type { Networks } from '../../../../../src/makers/built/networks/gives';
import type { VehicleCommission, VehicleWorks, NetworkVehicleWorks, Vehicles } from '../../../../../src/makers/built/vehicles/gives';
import vehicle from '../../../../../src/makers/built/vehicles/plug';
import type { FoundWay, WayKnot } from '../../../../../src/makers/built/ways/routes/search';

const location = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] as [number, number, number, number, number], body: 'A1' };
const world = placeKey(location);
const thing = (id: string) => placeKey({ ...location, thing: id });
const car = thing('workshop wagon');
const yard = thing('west yard'), market = thing('east yard');
const moment = steps(5);
const seed = 27, how = { ...NONE, peoples: 1 };
const commission: VehicleCommission = {
  address: car, station: yard, mission: { cruiseMps: 8, distanceM: 300, medium: 'ground', cargoKg: 80, cargoM3: 0.5, occupants: 1 },
  spot: { direction: [1, 0, 0], cellM: 10 }, heading: [0, 1, 0],
  conditions: { airBreathable: true, ground: { gradeTan: 0.02, bearingPa: 50_000, traction: 0.5, rail: false } },
  offers: [{
    id: 'motor works', since: 0n, craft: { material: { id: 'wood', thicknessM: 0.02,
      allowableStressPa: 500_000, lossMPerS: 1e-8 }, maxLengthM: 8, maxHeightM: 4, maxWidthM: 4,
      cargoHeightM: 1, otherDryMassKg: 40, lampInputW: 4 },
    support: { kind: 'wheel', count: 4, contactM2: 0.04, radiusM: 0.5, rollingResistance: 0.01, drivenShare: 0.5 },
    drive: { kind: 'engine', dryKg: 20, storesKg: 10, dragAreaM2: 0.6, energyJ: 2e7,
      efficiency: 0.6, inputLimitW: 2000, maxHeatW: 1000, maxThrustN: 2000 },
  }],
  history: { built: 0n, minimumThicknessM: 0.01, exposure: [
    { from: 0n, until: steps(1000), materialLossMultiplier: 1, growthCoverPerS: 0, wearMPerS: 0 },
  ], events: [] },
};

function corridor(): FoundWay {
  const knot = (positionM: Vec3): WayKnot => ({
    dir: [1, 0, 0], positionM, surfaceHeightM: 0, offsetFromSurfaceM: 0, layer: 'ground', mode: 'walk',
    level: 0, arriveMoment: 0n, cumulativeCostS: 0, cumulativeDistanceM: 0, why: 'survey fixture',
  });
  const knots = [knot([1000, 0, 0]), knot([1000, 130, 0])];
  return { worldAddress: world, radiusM: 1000, whoId: 'survey', departMoment: 0n, arriveMoment: 0n, totalCostS: 0,
    totalDurationS: 0, totalDistanceM: 130, knots, coarseKnots: knots, stats: { nodesExpanded: 0, edgesTested: 0, tilesMade: 0,
      samplesRead: 0, coarseLevel: 0, fineLevel: 0, windowsTotal: 0, windowsRefined: 0, mostHurry: 0 } };
}

const supplied: VehicleWorks = {
  commissions: [commission], stations: [{ address: yard, kinds: ['yard'] }, { address: market, kinds: ['yard'] }],
  corridors: [{ id: 'track', way: corridor(), from: yard, to: market, medium: 'ground', halfWidthM: 2,
    lanesPerDirection: 1, sweptClearanceM: 4, maxGradeTan: 0.02, minBearingPa: 40_000 }],
  crossings: [],
  freight: [{ address: thing('market freight'), from: yard, to: market, way: 'track', freightKg: 60,
    notBefore: 0n, direction: 1, lane: 0, gapM: 1, available: [car] }],
};

function given(work?: VehicleWorks) {
  const network: Networks & Partial<NetworkVehicleWorks> = { nets: () => succeeded([]), flow: () => failed({ kind: 'part-not-in-yet', what: 'flow fixture' }),
    ...work && { vehicleWorks: () => succeeded(work) } };
  const peoples = {
    people: { causes: { gravityMs2: 9.81, pressurePa: 101325 },
      baseRecord: { environment: { medium: 'air' }, body: { massKg: 75, limbs: 4, doorWidthM: 0.7, doorHeightM: 1.7, reachM: 0.6 } } },
  } as unknown as Peoples;
  const substances: Substances = {
    stuff: () => succeeded({ density: { value: 560 }, strength: { pullPa: { value: 1e6 } } } as Stuff),
    at: () => failed({ kind: 'part-not-in-yet', what: 'ground material fixture' }),
    material: () => failed({ kind: 'part-not-in-yet', what: 'material fixture' }),
  };
  const weather: Weather = {
    at: () => succeeded({ densityKgM3: 1.2, pressurePa: 101325, wind: { velocityMS: [0, 0, 0] } } as WeatherSample & { densityKgM3: number }),
    windMS: () => succeeded([0, 0, 0]),
  };
  const face = <T>(value: T): Face<T> => ({ async of() { return succeeded(value); } });
  const faces = { networks: face(network), peoples: face(peoples), substances: face(substances), weather: face(weather) };
  return (async (name: keyof typeof faces) => succeeded(faces[name])) as Take;
}

async function opened(work?: VehicleWorks) {
  const face = await vehicle.gives.vehicles.open(given(work), { seed, how });
  const take = (async () => succeeded(face)) as Take;
  const verb = (args: string[], flags: Record<string, string> = {}) => vehicle.verbs[0]!.answer({ args, flags, seed, how, moment, address: world, take });
  return { face, take, verb };
}

it('opens the vehicle verb on the face and passes through missing input by name', async () => {
  const { verb, take } = await opened();
  await expect(verb(['bases'])).resolves.toMatchObject({ ok: true });
  await expect(verb(['why', car])).resolves.toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  await expect(vehicle.doctor({ seed, how, moment, address: world }, take)).resolves.toMatchObject({ state: 'late' });
});

it('reads one commissioned carrier, dispatches freight and preserves light across levels', async () => {
  const { face, verb, take } = await opened(supplied);
  const why = await verb(['why', car]);
  expect(why).toMatchObject({ ok: true, value: { kind: 'working-design', address: car, design: {
    offer: 'motor works', vehicle: { material: { id: 'wood', densityKgM3: 560 }, crew: { massKg: 75 }, cargoKg: 80, speedMps: 8 },
  }, age: { state: 'working' } } });
  await expect(verb(['traffic', world])).resolves.toMatchObject({ ok: true, value: { shipments: 1, moving: 1 } });
  await expect(verb(['flow', world, '0', '2.29'], { cell: '20' })).resolves.toMatchObject({
    ok: true, value: { count: 1, flow: [{ count: 1, lampInputW: 4 }] },
  });
  const local = await face.of({ address: world, moment });
  expect(local.ok).toBe(true);
  if (!local.ok) return;
  const near = local.value.at({ direction: [1000, 40, -1], cellM: 1 });
  expect(near).toMatchObject({ ok: true, value: { count: 1, carriers: [{ address: car, lampInputW: 4 }] } });
  const close = local.value.at({ direction: [1000, 40, -1], cellM: 0.4 });
  expect(close).toMatchObject({ ok: true, value: { count: 1, parts: [{ address: car, lampInputW: 4 }] } });
  const fields = await vehicle.fields.open();
  const field = await fields[0]!.from!({ address: world, moment }, take);
  expect(field.ok && (field.value as () => number)()).toBe(1);
});

it('reports overbooking as unsatisfied freight and keeps why available', async () => {
  const { verb, face } = await opened({ ...supplied, freight: [{ ...supplied.freight[0]!, freightKg: 200 }] });
  await expect(verb(['traffic', world])).resolves.toMatchObject({ ok: false, error: { kind: 'outside-law', law: 'freight dispatch' } });
  const read: Awaited<ReturnType<Face<Vehicles>['of']>> = await face.of({ address: world, moment });
  expect(read.ok).toBe(true);
  await expect(verb(['why', car])).resolves.toMatchObject({ ok: true, value: { kind: 'working-design' } });
});

it('keeps freight on the same dated carrier between a yard and its transfer station', async () => {
  const move = supplied.freight[0]!;
  const returnMove = { ...move, address: thing('return freight'), from: market, to: yard, direction: -1 as const,
    notBefore: steps(1), transferFrom: move.address };
  const { verb } = await opened({ ...supplied, freight: [returnMove, move] });
  await expect(verb(['traffic', world])).resolves.toMatchObject({ ok: true, value: { shipments: 2, moving: 1 } });
  const bad = await opened({ ...supplied, freight: [{ ...returnMove, freightKg: move.freightKg + 1 }, move] });
  await expect(bad.verb(['traffic', world])).resolves.toMatchObject({ ok: false, error: { law: 'freight dispatch' } });
});

it('refuses freight if waiting pushes the trip past the service life', async () => {
  const move = supplied.freight[0]!;
  const aging = { ...commission, history: { ...commission.history, events: [{ kind: 'abandoned' as const, moment: steps(24) }] } };
  const late = { ...move, address: thing('returning freight'), from: market, to: yard, direction: -1 as const,
    notBefore: steps(1), transferFrom: move.address };
  const { verb } = await opened({ ...supplied, commissions: [aging], freight: [move, late] });
  await expect(verb(['traffic', world])).resolves.toMatchObject({
    ok: false, error: { law: 'freight dispatch', says: expect.stringContaining('out of service') },
  });
});

it('refuses a corridor from another world instead of drawing it in this world’s frame', async () => {
  const track = supplied.corridors[0]!;
  const foreign = { ...track, way: { ...track.way, worldAddress: placeKey({ ...location, body: 'A2' }) } };
  const { verb } = await opened({ ...supplied, corridors: [foreign] });
  await expect(verb(['traffic', world])).resolves.toMatchObject({ ok: false, error: { law: 'vehicle address' } });
});

it('reads the same fitted parts and dated material through the vehicle card and field', async () => {
  const { verb, take } = await opened(supplied);
  await expect(vehicle.doctor({ seed, how, moment, address: car }, take)).resolves.toMatchObject({
    state: 'healthy', next: 'vehicle fit ' + car, says: expect.stringContaining('fittings, working'),
  });
  const fitted = await verb(['fit', car]);
  expect(fitted).toMatchObject({ ok: true, value: { offer: 'motor works', rated: { lampInputW: 4 },
    parts: expect.arrayContaining([expect.objectContaining({ role: 'drive', massKg: 20 })]) } });
  const fields = await vehicle.fields.open();
  const layer = fields.find(field => field.id === 'things.vehicleThickness')!;
  const reading = await layer.from({ address: car, moment }, take);
  expect(reading.ok && reading.value()).toBeCloseTo(0.01999995, 10);
  expect(fitted).toMatchObject({ value: { age: { bearingThicknessM: reading.ok && reading.value() } } });
  const missing = await opened();
  expect(await missing.verb(['fit', car])).toMatchObject({ error: { kind: 'part-not-in-yet' } });
});

it('takes orders, surveyed roads and weighed loads from their actual stations', async () => {
  const { vehicleWorks } = await import('../../../../../src/engine/simulate/networks/transport');
  const { roadbed } = await import('../../../../../src/engine/simulate/settlements/roadbed');
  const { valueOf } = await import('../../../names/value');
  const way = corridor();
  const survey = { ...way, knots: way.knots.map((knot, i) => ({ ...knot, cumulativeDistanceM: i * 130 })) };
  let count = 0;
  const ground = { at: () => succeeded({ roadbed: { bearingPa: ++count === 1 ? 90000 : 40000, clearanceM: 4, lanesPerDirection: 1 },
    wayTerrain: { slopeTan: 0.02 } }) } as unknown as import('../../../../../src/kinds/land/planet/land/ground/gives').Ground;
  const vehicleSurvey = valueOf(roadbed(ground, survey));
  const route = { id: 'track', mover: 'cart', kind: 'road', fromAddress: yard, toAddress: market, waySurvey: survey,
    widthM: 4, vehicleSurvey, freight: [{ ...supplied.freight[0]!, way: thing('region/1/track') }] };
  const towns = [yard, market].map(address => ({ town: { address, works: [],
    plots: [{ use: 'work-smith', commissions: address === yard ? [commission] : [] }] } }));
  const infrastructure = (roads: unknown[]) => ({ bodyAddress: world, regions: [{ towns }],
    worldCiv: { regions: [{ regionAddress: thing('region/1'), routes: { routes: roads, missing: [] } }] } }
  ) as unknown as import('../../../../../src/makers/built/networks/grow/world').WorldInfrastructure;
  const made = valueOf(vehicleWorks(infrastructure([route])));
  expect(made.corridors).toMatchObject([{ id: thing('region/1/track'), minBearingPa: 40000, sweptClearanceM: 4 }]);
  expect(made.freight).toEqual(route.freight);
  const { face } = await opened(made);
  expect(valueOf(await face.of({ address: world, moment })).summary()).toMatchObject({ ok: true, value: { shipments: 1 } });
  expect(vehicleWorks(infrastructure([{ ...route, vehicleSurvey: undefined }]))).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
});

it('measures roadbed bearing and grade from ground normals and substances when roadbed is absent', async () => {
  const { roadbed } = await import('../../../../../src/engine/simulate/settlements/roadbed');
  const { valueOf } = await import('../../../names/value');
  const way = corridor();
  const survey = { ...way, knots: way.knots.map((knot, i) => ({ ...knot, cumulativeDistanceM: i * 130 })) };
  const ground = { at: ({ direction }: { direction: [number, number, number] }) =>
    succeeded({ reliefM: 0, figureRiseM: 0, normal: direction, rockId: 'basalt', looseM: 0.2 }) } as unknown as import('../../../../../src/kinds/land/planet/land/ground/gives').Ground;
  const substances: Substances = {
    at: () => succeeded({ sound: { bed: { bearingPa: 50_000, pieceM: 1e-3, rattleShare: 1 }, youngPa: 1e8 } }) as never,
    stuff: () => failed({ kind: 'nothing-there', address: world, what: 'rock' }),
    material: () => failed({ kind: 'nothing-there', address: world, what: 'material' }),
  };
  expect(valueOf(roadbed(ground, survey, { substances, widthM: 7 }))).toMatchObject({
    medium: 'ground', minBearingPa: 50_000, lanesPerDirection: 1, sweptClearanceM: 4.5, maxGradeTan: 0,
  });
  expect(valueOf(roadbed(ground, survey, { substances, widthM: 4.2 }))).toMatchObject({
    singleTrack: true, lanesPerDirection: 1,
  });
});

it('derives dated vehicle commissions and freight from town workshops and surveyed corridors', async () => {
  const { vehicleWorks } = await import('../../../../../src/engine/simulate/networks/transport');
  const { deriveWorldPeople, evaluateCivilisationAt, momentAtElapsedYears } = await import('../../../../../src/makers/built/settlements');
  const { EARTH, EARTH_GIVES } = await import('../../../makers/built/settlements/civilisation-worlds');
  const { valueOf } = await import('../../../names/value');
  const record = deriveWorldPeople({ ...EARTH, bodyAddress: world, gives: EARTH_GIVES }, { peoplesRarity: 1 },
    { forcePresent: true, originMoment: 0n, development: { choosesToStay: false } })!;
  const steamMoment = momentAtElapsedYears(0n, record.plan.steps.steam.firstReachedYears! + 120);
  const snapshot = evaluateCivilisationAt(record, steamMoment);
  const way = corridor();
  const survey = { ...way, knots: way.knots.map((knot, i) => ({ ...knot, cumulativeDistanceM: i * 130 })) };
  const route = {
    id: 'route-road-1', mover: 'cart' as const, kind: 'road' as const, fromAddress: yard, toAddress: market,
    waySurvey: survey, widthM: 7, traffic: 0.8,
    vehicleSurvey: { medium: 'ground' as const, minBearingPa: 60_000, sweptClearanceM: 4.5, maxGradeTan: 0.02, lanesPerDirection: 1 },
  };
  const towns = [yard, market].map((address, i) => ({
    town: { address, works: [], squares: [], plots: [{ id: address + '/plot/shop', use: i === 0 ? 'work-smith' : 'home-shop' }] },
  }));
  const infrastructure = {
    bodyAddress: world,
    regions: [{ towns }],
    worldCiv: {
      causes: record.causes, record, snapshot,
      regions: [{ regionAddress: thing('region/0'), routes: { routes: [route], missing: [] } }],
    },
  } as unknown as import('../../../../../src/makers/built/networks/grow/world').WorldInfrastructure;
  const made = valueOf(vehicleWorks(infrastructure));
  expect(made.commissions.length).toBe(1);
  expect(made.freight.length).toBe(1);
  const face = await vehicle.gives.vehicles.open(given(made), { seed, how });
  const read = valueOf(await face.of({ address: world, moment: steamMoment }));
  expect(valueOf(read.summary())).toMatchObject({ shipments: 1, lanes: 1, moving: 1 });
  expect(valueOf(await read.why(made.commissions[0]!.address))).toMatchObject({ kind: 'working-design', age: { state: 'working' } });
});
