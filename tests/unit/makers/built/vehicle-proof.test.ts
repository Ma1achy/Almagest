import { expect, it } from 'vitest';
import { build } from '../../../../src/makers/built/kit/build';
import { readVehicleHull } from '../../../../src/engine/simulate/ways/hull';
import { makeVehicle, type VehicleCauses } from '../../../../src/makers/built/vehicles/make';
import type { DriveKind, Support, VehicleLaw, VehicleMedium, VehicleSite } from '../../../../src/makers/built/vehicles/record';
import { placeKey } from '../../../../src/universe/address/place-key';

type Trip = readonly [medium: VehicleMedium, support: Support['kind'], drive: DriveKind, speedMps: number];
interface TrialWorld {
  readonly label: string;
  readonly gravityMS2: number;
  readonly densityKgM3: number;
  readonly breathable: boolean;
  readonly trips: readonly Trip[];
}

const worlds: readonly TrialWorld[] = [
  { label: 'Temperate sea', gravityMS2: 9.8, densityKgM3: 1.2, breathable: true, trips: [
    ['water', 'hull', 'current', 1], ['water', 'hull', 'muscle', 2], ['water', 'hull', 'muscle', 2.5], ['water', 'hull', 'wind', 2],
    ['water', 'hull', 'steam', 3], ['water', 'hull', 'steam', 5], ['underwater', 'pressure-hull', 'engine', 3], ['water', 'hull', 'atom', 6],
  ] },
  { label: 'Grassland', gravityMS2: 11, densityKgM3: 1.1, breathable: true, trips: [
    ['ground', 'leg', 'beast', 1], ['ground', 'wheel', 'beast', 2], ['ground', 'wheel', 'muscle', 2.5], ['ground', 'wheel', 'beast', 3],
    ['rail', 'wheel', 'steam', 9], ['rail', 'wheel', 'wire', 12], ['ground', 'wheel', 'engine', 15], ['ground', 'track', 'engine', 4],
  ] },
  { label: 'Dense air', gravityMS2: 1.5, densityKgM3: 5, breathable: true, trips: [
    ['ground', 'leg', 'beast', 1], ['air', 'wing', 'muscle', 6], ['air', 'wing', 'glide', 8], ['air', 'envelope', 'drift', 5],
    ['air', 'envelope', 'steam', 4], ['air', 'wing', 'engine', 20], ['air', 'rotor', 'engine', 10], ['air', 'wing', 'sun', 24],
  ] },
  { label: 'Snow and thin air', gravityMS2: 3.3, densityKgM3: 0.18, breathable: false, trips: [
    ['snow', 'runner', 'muscle', 1], ['snow', 'runner', 'beast', 2], ['snow', 'leg', 'beast', 2], ['snow', 'track', 'engine', 3],
    ['ground', 'wheel', 'wire', 6], ['snow', 'track', 'engine', 5], ['thin-air', 'wing', 'engine', 44], ['thin-air', 'wing', 'atom', 52],
  ] },
  { label: 'Airless colony', gravityMS2: 1.6, densityKgM3: 0, breathable: false, trips: [
    ['ground', 'wheel', 'wire', 2], ['ground', 'wheel', 'engine', 3], ['rail', 'wheel', 'wire', 4], ['vacuum', 'landing-leg', 'rocket', 8],
    ['ground', 'track', 'sun', 6], ['vacuum', 'landing-leg', 'rocket', 10], ['ground', 'wheel', 'sun', 14], ['vacuum', 'landing-leg', 'rocket', 14],
  ] },
];

const supports: Record<Support['kind'], Support> = {
  wheel: { kind: 'wheel', count: 4, contactM2: 0.14, radiusM: 0.5, drivenShare: 0.8, rollingResistance: 0.008 },
  runner: { kind: 'runner', count: 2, contactM2: 0.6, radiusM: 0.5, drivenShare: 1, rollingResistance: 0.04 },
  track: { kind: 'track', count: 2, contactM2: 1.2, radiusM: 0.5, drivenShare: 1, rollingResistance: 0.03 },
  leg: { kind: 'leg', count: 4, contactM2: 0.1, radiusM: 0.4, drivenShare: 1, rollingResistance: 0.065 },
  hull: { kind: 'hull', endWidthShare: 0.72, freeboardM: 0.24 },
  'pressure-hull': { kind: 'pressure-hull', depthM: 7, maxBallastKg: 40_000, collapsePressurePa: 180_000 },
  envelope: { kind: 'envelope', skinKgM2: 0.18, maxRadiusM: 14, filling: { kind: 'light-gas', densityKgM3: 0.2 } },
  wing: { kind: 'wing', areaM2: 54, liftCoefficient: 1.4, inducedDragFactor: 0.055 },
  rotor: { kind: 'rotor', areaM2: 24, figureOfMerit: 0.7 },
  'landing-leg': { kind: 'landing-leg', count: 4, contactM2: 0.3, radiusM: 0.3 },
};

function trial(world: TrialWorld, age: number): VehicleCauses {
  const [medium, support, kind, cruiseMps] = world.trips[age]!;
  const worldIndex = worlds.indexOf(world);
  const seed = 8017 + worldIndex * 9 + age;
  const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'proof-' + worldIndex, thing: 'vehicle ' + age });
  const water: VehicleSite['water'] = { liquid: 'water', densityKgM3: 1025, depthM: 20,
    currentAlongMps: kind === 'current' ? 1.2 : 0, iceCoverShare: 0 };
  const air: VehicleSite['air'] = { densityKgM3: world.densityKgM3, pressurePa: 80_000 * world.densityKgM3,
    temperatureK: 280, breathable: world.breathable, windAlongMps: kind === 'wind' ? 15 : kind === 'drift' ? cruiseMps : 0 };
  const flight = medium === 'air' || medium === 'thin-air';
  const shoulderM = worldIndex % 2 === 0 ? 0.7 : 1.05;
  const crew = { massKg: 58 + worldIndex * 9, occupiedWidthM: shoulderM, occupiedHeightM: 1.28 + worldIndex * 0.13,
    limbs: worldIndex % 2 === 0 ? 4 : 6, reachM: shoulderM * 0.9, breath: 'air' as const };
  const wet = medium === 'water' || medium === 'underwater';
  const fitting: Support = kind === 'drift' ? { ...supports.envelope as Extract<Support, { kind: 'envelope' }>,
    filling: { kind: 'heated-air', gasTemperatureK: 390, heatLossWM2: 40, burnerW: 110_000, heatStoreJ: 15e6 } } : supports[support];
  const cycle = worldIndex === 1 && kind === 'muscle';
  const cargoKg = cycle ? 15 : 15 + age * 17 + worldIndex * 5;
  const occupants = cycle ? 1 : age % 3 + 1;
  return {
    seed, mission: { address, medium, crew, cruiseMps, cargoKg, occupants,
      cargoM3: wet ? 3.5 + age * 0.5 : 0.4 + age * 0.2, distanceM: medium === 'vacuum' ? 90 : 150 + age * 40 },
    craft: { material: { id: age < 4 ? 'wood sample' : 'alloy sample', densityKgM3: age < 4 ? 500 : 2650,
      thicknessM: age < 4 ? 0.014 : 0.004, allowableStressPa: 3e6, lossMPerS: 1e-12 },
      maxLengthM: 29, maxWidthM: 30, maxHeightM: 30, otherDryMassKg: kind === 'muscle' ? 4 : 32,
      cargoHeightM: wet ? 1 : 0.65, lampInputW: age >= 4 ? 2 : 0,
      lifeSupport: { breathable: 'air', enduranceS: 12_000, inputW: 4 } },
    support: fitting,
    drive: { kind, efficiency: kind === 'glide' ? 1 : 0.72, inputLimitW: kind === 'muscle' ? (wet ? 2400 : 430) : 2.4e6,
      energyJ: kind === 'muscle' ? 240_000 : 85e6, dryKg: kind === 'muscle' ? 2 : age * 7,
      storesKg: medium === 'vacuum' ? 55 : age, dragAreaM2: wet ? 0.12 : flight ? 0.05 : 0.3,
      maxThrustN: 110_000, maxHeatW: 600_000, exhaustMps: 2200, sailM2: 24 },
    site: { gravityMS2: world.gravityMS2, water: wet ? water : undefined, air, glideHeightM: kind === 'glide' ? 100 : undefined,
      ground: { gradeTan: 0.025, bearingPa: 120_000, traction: 0.55, rail: medium === 'rail' } },
  };
}

it('checks one 40-row sheet of causes across five worlds and eight workshop ages', () => {
  const rows: string[] = ['World\tAge\tSeed\tAddress\tMedium\tSupport\tDrive\tLoad kg\tSpeed m/s\tInput W\tWork W\tHeat W\tRange m\tDraught m\tLift N'];
  const cells = new Set<string>();
  for (const world of worlds) for (let age = 0; age < world.trips.length; age++) {
    const causes = trial(world, age);
    const result = makeVehicle(causes, readVehicleHull);
    expect(result, world.label + ' age ' + age + ' ' + JSON.stringify(result)).toMatchObject({ ok: true });
    if (!result.ok) continue;
    const v = result.value;
    expect(v.inputW).toBeCloseTo(v.workW + v.heatW);
    const assembled = build(v.fittings!, { built: 0n, moment: 0n });
    if (!assembled.ok) throw new Error(assembled.error.kind);
    expect(assembled.value.massKg).toBeCloseTo(v.massKg, 8);
    expect(assembled.value.inputW).toBeCloseTo(v.inputW, 8);
    expect(assembled.value.workW).toBeCloseTo(v.workW, 8);
    expect(v.fittings!.find(part => part.id === 'drive')!.massKg).toEqual(causes.drive.dryKg);
    expect(v.fittings!.filter(part => part.role === 'place').every(part => part.massKg === v.crew.massKg)).toBe(true);
    expect(v.rangeM === 'unbounded' || v.rangeM >= v.distanceM).toBe(true);
    expect(v.draughtM === undefined || v.draughtM < causes.site.water!.depthM).toBe(true);
    if (v.support.kind === 'envelope' || v.support.kind === 'rotor') expect(v.liftN).toBeCloseTo(v.massKg * causes.site.gravityMS2);
    cells.add(world.label + ':' + age);
    rows.push([world.label, age + 1, causes.seed, v.address, v.medium, v.support.kind, v.drive, v.cargoKg, v.speedMps,
      v.inputW, v.workW, v.heatW, v.rangeM, v.draughtM, v.liftN].map(cell => typeof cell === 'number' ? Number(cell.toPrecision(7)) : cell ?? '').join('\t'));
  }
  expect(cells.size).toBe(40);
  if (process.env.ALMAGEST_VEHICLE_PROOF === '1') for (const row of rows) console.log('VEHICLE_PROOF ' + row);
});

it('refuses one planted fault for each vehicle law', () => {
  const ground = trial(worlds[1]!, 7), rail = trial(worlds[1]!, 4), sea = trial(worlds[0]!, 0);
  const balloon = trial(worlds[2]!, 3), light = trial(worlds[2]!, 4), plane = trial(worlds[2]!, 5);
  const sailor = trial(worlds[0]!, 3), submarine = trial(worlds[0]!, 6);
  const wet = sea.site.water!;
  const cases: Record<VehicleLaw, VehicleCauses> = {
    dimensions: { ...ground, mission: { ...ground.mission, cargoKg: -1 } },
    craft: { ...ground, craft: { ...ground.craft, maxWidthM: 0.1 } },
    support: { ...ground, support: supports.envelope },
    bearing: { ...ground, site: { ...ground.site, ground: { ...ground.site.ground!, bearingPa: 1 } } },
    rail: { ...rail, site: { ...rail.site, ground: { ...rail.site.ground!, rail: false } } },
    gradient: { ...rail, site: { ...rail.site, ground: { ...rail.site.ground!, gradeTan: 25 } } },
    water: { ...sea, site: { ...sea.site, water: undefined } },
    buoyancy: { ...sea, mission: { ...sea.mission, cargoKg: 900_000 } },
    draught: { ...sea, site: { ...sea.site, water: { ...wet, depthM: 0.001 } } },
    pressure: { ...submarine, support: { kind: 'pressure-hull', depthM: 7, maxBallastKg: 40_000, collapsePressurePa: 1 } },
    buckling: { ...balloon, support: { ...balloon.support as Extract<Support, { kind: 'envelope' }>,
      filling: { kind: 'vacuum', youngPa: 1e6, poisson: 0.3, densityKgM3: 2700 } } },
    air: { ...light, mission: { ...light.mission, occupants: 0 }, site: { ...light.site, air: undefined } },
    lift: { ...plane, mission: { ...plane.mission, cruiseMps: 1 } },
    wind: { ...sailor, site: { ...sailor.site, air: { ...sailor.site.air!, windAlongMps: 0 } } },
    current: { ...sea, site: { ...sea.site, water: { ...wet, currentAlongMps: 0 } } },
    breath: { ...ground, craft: { ...ground.craft, lifeSupport: undefined },
      site: { ...ground.site, air: { ...ground.site.air!, breathable: false } } },
    controls: { ...ground, mission: { ...ground.mission, crew: { ...ground.mission.crew, limbs: 0 } } },
    thrust: { ...ground, drive: { ...ground.drive, maxThrustN: 2 } },
    power: { ...ground, drive: { ...ground.drive, inputLimitW: 1 } },
    heat: { ...ground, drive: { ...ground.drive, maxHeatW: 0 } },
    range: { ...ground, drive: { ...ground.drive, energyJ: 0 } },
  };
  for (const [law, scenario] of Object.entries(cases))
    expect(makeVehicle(scenario, readVehicleHull), law).toMatchObject({ ok: false, error: { kind: 'refused-vehicle', law } });
  expect(makeVehicle({ ...plane, site: { ...plane.site, air: { ...plane.site.air!, windAlongMps: 3 * plane.mission.cruiseMps } } }, readVehicleHull))
    .toMatchObject({ ok: false, error: { law: 'lift' } });
  expect(makeVehicle({ ...balloon, support: { ...balloon.support as Extract<Support, { kind: 'envelope' }>,
    filling: { kind: 'heated-air', gasTemperatureK: 390, heatLossWM2: 40, burnerW: 1, heatStoreJ: 15e6 } } }, readVehicleHull))
    .toMatchObject({ ok: false, error: { law: 'power' } });
});

import { kitSheet } from './kit-sheet';

it('uses the same parts for thirty designs and propagates a changed frame', () => {
  const trips = [[0, 6], [1, 1], [1, 4], [2, 2], [2, 3], [2, 6], [3, 0], [3, 3], [4, 3]] as const;
  kitSheet(trips.map(([world, age]) => {
    const result = makeVehicle(trial(worlds[world]!, age), readVehicleHull);
    if (!result.ok) throw new Error(result.error.says);
    return result.value;
  }));
});
