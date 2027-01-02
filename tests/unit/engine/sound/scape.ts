import { succeeded } from '../../../../src/core/result';
import { materialRow } from '../../../../src/core/physics/matter/types';
import { substance } from '../../../../src/core/physics/matter/substances';
import type { Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { placeKey } from '../../../../src/universe/address/place-key';
import type { Around, Walker } from '../../../../src/engine/sound/around/here';

export const RADIUS_M = 6_000_000;
export const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' });
export const stone = materialRow({ sub: [substance('granite'), 0xffffffff, 0xffffffff, 0xffffffff], share: [1, 0, 0, 0] });
export const earth = materialRow({ sub: [substance('stained soil'), 0xffffffff, 0xffffffff, 0xffffffff], share: [1, 0, 0, 0] });
export const walker: Walker = { atM: [0, 0, RADIUS_M + 1.7], forward: [1, 0, 0], up: [0, 0, 1], speedMps: 1.3 };

export interface Scene {
  readonly windMps?: number;
  readonly pressurePa?: number;
  readonly rainMmH?: number;
  readonly cover?: { readonly share: number; readonly heightM: number };
  readonly animals?: boolean;
  readonly sea?: boolean;
  readonly townPeople?: number;
  readonly walls?: number;
}

const vapour = { name: 'water', triplePointK: 273.16, triplePressurePa: 611.657, latentHeatJKg: 2501000, gasConstantJKgK: 461.5, liquidDensityKgM3: 1000, refractiveIndex: 1.333 };
const tool = { media: { feeds: { water: 0, air: 0, land: 1 }, rests: { water: 0 } } };

function chamber(halfM: number, from: Vec3, way: Vec3) {
  const centre: Vec3 = [0, 0, RADIUS_M + 1.7];
  let near = Infinity, axis = 0, side = 1;
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
    const at = (centre[i]! + s * halfM - from[i]!) / way[i]!;
    if (Number.isFinite(at) && at > 1e-6 && at <= 1 && at < near) { near = at; axis = i; side = s; }
  }
  if (!Number.isFinite(near)) return null;
  const normal: Vec3 = [0, 0, 0];
  (normal as number[])[axis] = -side;
  const floor = axis === 2 && side < 0;
  return { atM: from.map((x, i) => x + way[i]! * near) as unknown as Vec3, normal, what: floor ? 'soil floor' : 'granite wall', stuffId: floor ? 'soil' : 'granite', stuff: floor ? earth : stone };
}

export function around(scene: Scene, at: Walker = walker): Around {
  const animal = { record: { id: 'test-beast', name: 'test beast', role: 'eater', cladeId: 'x', body: { massKg: { value: 30 } }, ...tool }, variant: { massScale: 1 }, densityPerM2: 0.2, activity: 1 };
  const tree = { record: { id: 'test-tree', name: 'tree', role: 'producer', cladeId: 'clade:flora:broadleaf' }, biomassKgKm2: 1 };
  const web = { cover: scene.cover ?? { share: 0, heightM: 0 }, species: [tree, ...scene.animals ? [animal] : []] };
  const wet = { surfacePresent: true, surfaceLevelM: -0.2, depthM: 3, bedHeightM: -3, liquid: 'water', bodyKind: 'sea', warmthK: 285, saltGKg: 35, flowVectorBodyMS: [0, 0, 0], flowSpeedMS: 0,
    sound: { surfAcousticPowerWm2: 0.01, streamTurbulencePowerWm2: 0 }, wave: { significantHeightM: 1, peakPeriodS: 7 } };
  const dry = { ...wet, surfacePresent: false, bodyKind: 'none' };
  const air = { vapour, pressurePa: scene.pressurePa ?? 101325, temperatureK: 288, relativeHumidity: 0.6, mixingRatioKgKg: 0.0064, altitudeM: 0,
    wind: { velocityMS: [scene.windMps ?? 0, 0, 0], speed10mMS: scene.windMps ?? 0, unresolvedGustRmsMS: 0.4 },
    sky: { precipitation: { kind: scene.rainMmH ? 'rain' : 'none', groundRateMmH: scene.rainMmH ?? 0 } } };
  const halfM = scene.walls;
  const sweep = (from: Vec3, way: Vec3) => succeeded(halfM ? chamber(halfM, from, way)
    : way[2] < 0 && from[2] + way[2] <= RADIUS_M ? { atM: [from[0], from[1], RADIUS_M] as Vec3, normal: [0, 0, 1] as Vec3, what: 'ground', stuffId: 'granite', stuff: stone } : null);
  return {
    address, moment: 0n, seed: 7, walker: at, radiusM: RADIUS_M, groundM: () => succeeded(0),
    waters: succeeded({ at: spot => succeeded((scene.sea && spot.direction[0] > 1e-6 ? wet : dry) as never) }),
    weather: succeeded({ at: () => succeeded(air as never), windMS: () => succeeded([0, 0, 0] as never) }),
    life: succeeded({ web: () => succeeded(web as never), numbers: () => succeeded({} as never), fuels: () => succeeded({} as never) }),
    ground: succeeded({ radiusM: RADIUS_M, at: () => succeeded({ reliefM: 0, figureRiseM: 0, looseM: 0, rockId: 'granite' } as never) }),
    contact: succeeded({ sweep, sweepBody: sweep } as never),
    peoples: scene.townPeople ? succeeded({ sites: () => succeeded([{ address: `${address}/site`, tier: 'village', populationCount: scene.townPeople, urbanRadiusM: 150 }] as never) } as never) : { ok: false, error: { kind: 'off', face: 'peoples', giver: 'settlements' } },
    vehicles: { ok: false, error: { kind: 'off', face: 'vehicles', giver: 'vehicles' } },
    substances: succeeded({ material: () => succeeded(stone), at: () => succeeded({ recipe: stone, wet: 0 } as never) } as never),
  };
}
