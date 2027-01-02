import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import type { Face, Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import type { Ground, GroundPlace } from '../../../../../src/kinds/land/planet/land/ground/gives';
import wayPlug from '../../../../../src/engine/simulate/ways/plug';
import { evaluateWayStep } from '../../../../../src/makers/built/ways/routes/cost';
import { wayBase } from '../../../../../src/makers/built/ways/record';
import { groundSourceFromPlanet } from '../../../../../src/makers/built/ways/ground-sample';
import type { WayGroundPlace, WayWeatherSample } from '../../../../../src/makers/built/ways/gives';
import type { WaterReading } from '../../../../../src/makers/land/waters/face';
import type { Waters } from '../../../../../src/makers/land/waters/gives';
import type { Weather } from '../../../../../src/makers/land/weather/gives';
import { NONE } from '../../../../../src/universe/common';

const asked = { address: placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' }), moment: 12n };
const missing = { kind: 'part-not-in-yet', what: 'ground patch' } as const;
const ground: Face<Ground> = { async of() { return failed(missing); } };

it('opens ways by address and keeps the reason when the ground has not been made', async () => {
  const take = (async name => name === 'ground'
    ? succeeded(ground)
    : failed({ kind: 'not-in-yet', face: name, asker: wayPlug.id })) as Take;
  const ways = await wayPlug.gives.ways.open(take);
  expect(await ways.of(asked)).toEqual(failed(missing));
});

it('uses medium-relative speed to hold a heading through wind and current', () => {
  const sea = groundSourceFromPlanet({ worldAddress: asked.address, radiusM: 1000, heightM: () => -10, waterSurfaceM: () => 0 });
  const still = sea.sample([0, 0, 1], 2, asked.moment);
  const heading: [number, number, number] = [1, 0, 0];
  const boat = wayBase('boat');
  const current = { ...still, waterFlowMps: [1, 0, 0] as [number, number, number] };
  expect(evaluateWayStep(boat, still, current, 'water', 'water', 0, 0, 10, heading).speedMps).toBeCloseTo(2.6);
  expect(evaluateWayStep(boat, current, current, 'water', 'water', 0, 0, 10, [-1, 0, 0]).speedMps).toBeCloseTo(0.6);

  const flier = wayBase('flier');
  const airspeed = flier.parts.air.speedMps;
  const gust = { ...still, windMS: [0, airspeed * 0.6, 0] as [number, number, number] };
  expect(evaluateWayStep(flier, gust, gust, 'air', 'air', 20, 20, 10, heading).speedMps).toBeCloseTo(airspeed * 0.8);
  expect(evaluateWayStep(flier, gust, { ...gust, windMS: [0, airspeed * 2, 0] }, 'air', 'air', 20, 20, 10, heading)).toMatchObject({ blocked: true });
});

it('routes through sampled terrain and returns the missing-water fault from a tile', async () => {
  const flat = groundSourceFromPlanet({ worldAddress: asked.address, radiusM: 1000, heightM: () => 0 });
  const waterFault = { kind: 'part-not-in-yet', what: 'river surface' } as const;
  let missingWater = false;
  const land: Face<Ground> = { async of() { return succeeded({ radiusM: flat.radiusM, at({ direction, cellM }) {
    const at: GroundPlace & WayGroundPlace = { reliefM: 0, figureRiseM: 0, looseM: 0, rockId: 'rock', normal: direction,
      wayTerrain: flat.sample(direction, cellM, asked.moment) };
    return succeeded(at);
  } }); } };
  const waters: Face<Waters> = { async of() { return succeeded({ at: () => missingWater ? failed(waterFault)
    : succeeded({ surfacePresent: false, flowVectorBodyMS: [0, 0, 0] } as WaterReading) }); } };
  const weather: Face<Weather> = { async of() { return succeeded({
    at: () => succeeded({ pressurePa: 101325, temperatureK: 288, densityKgM3: 1.225 } as WayWeatherSample),
    windMS: () => succeeded([0, 0, 0]),
  }); } };
  const faces = { ground: land, waters, weather };
  const take = (async (name: keyof typeof faces) => succeeded(faces[name])) as Take;
  const ways = await wayPlug.gives.ways.open(take);
  const opened = await ways.of(asked);
  if (!opened.ok) expect.fail(JSON.stringify(opened.error));
  const route = { from: [1, 0, 0], to: [1, 0.01, 0], mover: 'walker' } as const;
  const ends = { ...route, from: [...route.from] as [number, number, number], to: [...route.to] as [number, number, number] };
  expect(await opened.value.between(ends)).toMatchObject({ ok: true, value: { departMoment: asked.moment, worldAddress: asked.address } });
  const toolTake = (async () => succeeded(ways)) as Take;
  await expect(wayPlug.verbs[0]!.answer({
    args: ['route', asked.address, 'walker', '0', '0', '0', '0.5'], flags: {}, seed: 9,
    how: NONE, moment: asked.moment, address: null, take: toolTake,
  })).resolves.toMatchObject({ ok: true, value: { departMoment: asked.moment, worldAddress: asked.address } });
  missingWater = true;
  expect(await opened.value.between(ends)).toEqual(failed(waterFault));
});

it('lists movers in a bare invocation and names the older actions that still need a page', async () => {
  const take = (async name => failed({ kind: 'not-in-yet', face: name, asker: wayPlug.id })) as Take;
  const ctx = { flags: {}, seed: 9, how: NONE, moment: asked.moment, address: null, take };
  await expect(wayPlug.verbs[0]!.answer({ ...ctx, args: ['bases'] })).resolves.toMatchObject({
    ok: true, value: { bases: expect.arrayContaining([expect.objectContaining({ id: 'wheeled' })]) },
  });
  await expect(wayPlug.verbs[0]!.answer({ ...ctx, args: ['ship', 'A1', 'A2'] })).resolves.toMatchObject({
    ok: false, error: { kind: 'part-not-in-yet', what: 'the addressed way ship tool' },
  });
});

it('derives slope, grip and canopy cover from ground, waters and life when wayTerrain is absent', async () => {
  const land: Face<Ground> = { async of() { return succeeded({ radiusM: 1000, at({ direction }) {
    const l = Math.hypot(...direction);
    return succeeded({ reliefM: 10, figureRiseM: 0, looseM: 0.4, rockId: 'basalt', normal: [direction[0] / l, direction[1] / l, direction[2] / l] as [number, number, number] });
  } }); } };
  const waters: Face<Waters> = { async of() { return succeeded({ at: () =>
    succeeded({ surfacePresent: false, bodyKind: 'none', iceCoverShare: 0, flowVectorBodyMS: [0, 0, 0] } as WaterReading) }); } };
  const weather: Face<Weather> = { async of() { return succeeded({
    at: () => succeeded({ pressurePa: 101325, temperatureK: 288, densityKgM3: 1.225 } as WayWeatherSample),
    windMS: () => succeeded([0, 0, 0]),
  }); } };
  let lifeReads = 0;
  const life = { async of() { return succeeded({ web: ({ direction }: { direction: [number, number, number] }) => {
    lifeReads++;
    const length = Math.hypot(...direction);
    return Math.abs(length - 1) <= 1e-6
      ? succeeded({ cover: { share: 0.35, heightM: 12 } })
      : failed({ kind: 'outside-law', law: 'life sample', says: 'Give a unit direction and a positive cell size in metres' } as const);
  } }); } };
  const faces = { ground: land, waters, weather, life };
  const take = (async (name: keyof typeof faces) => succeeded(faces[name])) as Take;
  const ways = await wayPlug.gives.ways.open(take);
  const opened = await ways.of(asked);
  if (!opened.ok) expect.fail(JSON.stringify(opened.error));
  const wheeledRoute = await opened.value.between({ from: [1, 0, 0], to: [1, 0.01, 0], mover: 'wheeled', layer: 'ground' });
  expect(wheeledRoute).toMatchObject({ ok: true, value: { worldAddress: asked.address, totalDistanceM: expect.any(Number) } });
  expect(lifeReads).toBe(0);
  const route = await opened.value.between({ from: [1, 0, 0], to: [1, 0.01, 0], mover: 'walker', layer: 'ground' });
  expect(route).toMatchObject({ ok: true, value: { worldAddress: asked.address, totalDistanceM: expect.any(Number) } });
  expect(lifeReads).toBeGreaterThan(0);

  const steep: Face<Ground> = { async of() { return succeeded({ radiusM: 1000, at() {
    return succeeded({ reliefM: 10, figureRiseM: 0, looseM: 0.4, rockId: 'basalt', normal: [0.2, 0.98, 0] as [number, number, number] });
  } }); } };
  const steepWays = await wayPlug.gives.ways.open((async (name: keyof typeof faces) => succeeded(name === 'ground' ? steep : faces[name])) as Take);
  const steepOpen = await steepWays.of(asked);
  if (!steepOpen.ok) expect.fail(JSON.stringify(steepOpen.error));
  expect(await steepOpen.value.between({ from: [1, 0, 0], to: [1, 0.01, 0], mover: 'wheeled', layer: 'ground' })).toMatchObject({
    ok: false, error: { kind: 'outside-law', law: 'way' },
  });
});

it('samples only the cells the way search visits instead of whole tiles on blocked endpoints', async () => {
  let groundReads = 0;
  const land: Face<Ground> = { async of() { return succeeded({ radiusM: 1000, at({ direction }) {
    groundReads++;
    const l = Math.hypot(...direction);
    return succeeded({ reliefM: 10, figureRiseM: 0, looseM: 0.4, rockId: 'basalt', normal: [direction[0] / l, direction[1] / l, direction[2] / l] as [number, number, number] });
  } }); } };
  const waters: Face<Waters> = { async of() { return succeeded({ at: () =>
    succeeded({ surfacePresent: false, bodyKind: 'none', iceCoverShare: 0, flowVectorBodyMS: [0, 0, 0] } as WaterReading) }); } };
  const weather: Face<Weather> = { async of() { return succeeded({
    at: () => succeeded({ pressurePa: 101325, temperatureK: 288, densityKgM3: 1.225 } as WayWeatherSample),
    windMS: () => succeeded([0, 0, 0]),
  }); } };
  const life = { async of() { return failed({ kind: 'nothing-there', address: asked.address, what: 'life' } as const); } };
  const faces = { ground: land, waters, weather, life };
  const ways = await wayPlug.gives.ways.open((async (name: keyof typeof faces) => succeeded(faces[name])) as Take);
  const opened = await ways.of(asked);
  if (!opened.ok) expect.fail(JSON.stringify(opened.error));
  expect(await opened.value.between({ from: [1, 0, 0], to: [1, 0.01, 0], mover: 'boat', layer: 'water' })).toMatchObject({
    ok: false, error: { kind: 'outside-law', law: 'way' },
  });
  expect(groundReads).toBeLessThan(10);
});

it('samples air at or above the sea surface when the seabed lies below datum', async () => {
  const land: Face<Ground> = { async of() { return succeeded({ radiusM: 1000, at({ direction }) {
    const l = Math.hypot(...direction);
    return succeeded({ reliefM: -25, figureRiseM: 0, looseM: 0.2, rockId: 'basalt', normal: [direction[0] / l, direction[1] / l, direction[2] / l] as [number, number, number] });
  } }); } };
  const waters: Face<Waters> = { async of() { return succeeded({ at: () =>
    succeeded({ surfacePresent: true, surfaceLevelM: 0, bodyKind: 'sea', iceCoverShare: 0, flowVectorBodyMS: [0, 0, 0] } as WaterReading) }); } };
  const weather: Face<Weather> = { async of() { return succeeded({
    at: ({ heightM }) => (heightM ?? 0) < 0
      ? failed({ kind: 'outside-law', law: 'weather', says: `Give a non-negative height in metres. Received ${heightM}` })
      : succeeded({ pressurePa: 101325, temperatureK: 288, densityKgM3: 1.225 } as WayWeatherSample),
    windMS: ({ heightM }) => (heightM ?? 0) < 0
      ? failed({ kind: 'outside-law', law: 'weather', says: `Give a non-negative height in metres. Received ${heightM}` })
      : succeeded([0, 0, 0]),
  }); } };
  const life = { async of() { return failed({ kind: 'nothing-there', address: asked.address, what: 'life' } as const); } };
  const faces = { ground: land, waters, weather, life };
  const take = (async (name: keyof typeof faces) => succeeded(faces[name])) as Take;
  const ways = await wayPlug.gives.ways.open(take);
  const opened = await ways.of(asked);
  if (!opened.ok) expect.fail(JSON.stringify(opened.error));
  expect(await opened.value.between({ from: [1, 0, 0], to: [1, 0.01, 0], mover: 'boat', layer: 'water' })).toMatchObject({
    ok: true, value: { worldAddress: asked.address, totalDistanceM: expect.any(Number) },
  });
});

it('reads water currents only for drifting water travel and wind only for flight', async () => {
  let flowReads = 0;
  let windReads = 0;
  const land: Face<Ground> = { async of() { return succeeded({ radiusM: 1000, at({ direction }) {
    const l = Math.hypot(...direction);
    return succeeded({ reliefM: -2, figureRiseM: 0, looseM: 0.2, rockId: 'basalt', normal: [direction[0] / l, direction[1] / l, direction[2] / l] as [number, number, number] });
  } }); } };
  const waters: Face<Waters> = { async of() { return succeeded({ at: () => succeeded({
    surfacePresent: true, surfaceLevelM: -1.8, bodyKind: 'river', iceCoverShare: 0,
    get flowVectorBodyMS(): [number, number, number] { flowReads++; return [0, 0, 0]; },
  } as WaterReading) }); } };
  const deepWaters: Face<Waters> = { async of() { return succeeded({ at: () => succeeded({
    surfacePresent: true, surfaceLevelM: 0, bodyKind: 'sea', iceCoverShare: 0,
    get flowVectorBodyMS(): [number, number, number] { flowReads++; return [0, 0, 0]; },
  } as WaterReading) }); } };
  const weather: Face<Weather> = { async of() { return succeeded({
    at: () => succeeded({ pressurePa: 101325, temperatureK: 288, densityKgM3: 1.225 } as WayWeatherSample),
    windMS: () => { windReads++; return succeeded([0, 0, 0]); },
  }); } };
  const life = { async of() { return failed({ kind: 'nothing-there', address: asked.address, what: 'life' } as const); } };
  const faces = { ground: land, waters, weather, life };
  const ways = await wayPlug.gives.ways.open((async (name: keyof typeof faces) => succeeded(faces[name])) as Take);
  const opened = await ways.of(asked);
  if (!opened.ok) expect.fail(JSON.stringify(opened.error));

  expect(await opened.value.between({ from: [1, 0, 0], to: [1, 0.01, 0], mover: 'wheeled', layer: 'ground' })).toMatchObject({ ok: true });
  expect(flowReads).toBe(0);
  expect(windReads).toBe(0);

  expect(await opened.value.between({ from: [1, 0, 0], to: [1, 0.01, 0], mover: 'flier', layer: 'air' })).toMatchObject({ ok: true });
  expect(flowReads).toBe(0);
  expect(windReads).toBeGreaterThan(0);

  const seaWays = await wayPlug.gives.ways.open((async (name: keyof typeof faces) => succeeded(name === 'waters' ? deepWaters : faces[name])) as Take);
  const seaOpen = await seaWays.of(asked);
  if (!seaOpen.ok) expect.fail(JSON.stringify(seaOpen.error));
  const beforeBoatWind = windReads;
  expect(await seaOpen.value.between({ from: [1, 0, 0], to: [1, 0.01, 0], mover: 'boat', layer: 'water' })).toMatchObject({ ok: true });
  expect(flowReads).toBeGreaterThan(0);
  expect(windReads).toBe(beforeBoatWind);
});

it('takes ice that carries a mover as ground at the level of the water, and leaves water to one too heavy for it', async () => {
  const land: Face<Ground> = { async of() { return succeeded({ radiusM: 1000, at: ({ direction }) =>
    succeeded({ reliefM: -30, figureRiseM: 0, looseM: 0, rockId: 'basalt', normal: unitOf(direction) }) }); } };
  const waters: Face<Waters> = { async of() { return succeeded({ at: () => succeeded({
    surfacePresent: true, surfaceLevelM: 0, bodyKind: 'sea', iceCoverShare: 0.6, iceCarriesKg: 500, iceGrip: 0.12, flowVectorBodyMS: [0, 0, 0],
  } as unknown as WaterReading) }); } };
  const weather: Face<Weather> = { async of() { return succeeded({
    at: () => succeeded({ pressurePa: 101325, temperatureK: 268, densityKgM3: 1.3 } as WayWeatherSample),
    windMS: () => succeeded([0, 0, 0]),
  }); } };
  const life = { async of() { return failed({ kind: 'nothing-there', address: asked.address, what: 'life' } as const); } };
  const faces = { ground: land, waters, weather, life };
  const ways = await wayPlug.gives.ways.open((async (name: keyof typeof faces) => succeeded(faces[name])) as Take);
  const opened = await ways.of(asked);
  if (!opened.ok) expect.fail(JSON.stringify(opened.error));
  const between = (mover: string) => opened.value.between({ from: [1, 0, 0], to: [1, 0.01, 0], mover });
  expect(await between('walker')).toMatchObject({ ok: true });
  expect(await between('wheeled')).toMatchObject({ ok: false });
});
const unitOf = (v: readonly number[]): [number, number, number] => { const l = Math.hypot(...v); return [v[0]! / l, v[1]! / l, v[2]! / l]; };
