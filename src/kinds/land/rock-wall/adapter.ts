import { add, across, clamp, cross, dot, scale, unit } from '../../../core/math/vec';
import type { MaterialRow, Vector3 } from '../../../core/physics/matter/types';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Metres } from '../../../core/units';
import type { SurfaceHere } from '../../../engine/render/matter/gives';
import { atPlace } from '../../../engine/run/fields/addressed';
import { KINDS } from '../../../engine/simulate/matter/kinds';
import type { GroundEmitterInput } from '../../../makers/shared/light/adapters/emit/surface';
import type { RockMaterialId } from '../../../makers/land/terrain/crags/rock-profiles';
import {
  rockFaceFromHistory,
  type RockFaceRecord,
  type WorldRockHistory,
} from '../../../makers/land/terrain/rock-look/records';
import {
  bankedSoilAt,
  screeApronAt,
  screeStonesIn,
  type BankedSoilSample,
  type ScreeApronSample,
  type ScreeStoneRecord,
} from '../../../makers/land/terrain/rock-look/scree';
import {
  evalRockSolid,
  packRockSolidRecord,
  rockSubpixelRoughness,
  rockSubpixelStoneCover,
} from '../../../makers/land/terrain/rock-look/solid';
import { rockWallSurfaceSampleAt, type RockWallSurfaceSample } from '../../../makers/land/terrain/rock-look/weathering';
import type { Answer, AnswerFault, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import { seededWallRock } from './seeded';

export interface WallFrame {
  readonly originM: Vector3;
  readonly tangent: Vector3;
  readonly outward: Vector3;
  readonly up: Vector3;
}

export interface WallSurfaceAdapter {
  readonly surface: SurfaceHere;
  readonly patch: GroundEmitterInput;
  readonly sample: RockWallSurfaceSample;
  readonly material: MaterialRow;
}

export interface WallVolumeAdapter {
  readonly signedDistanceM: Metres;
  readonly safeStepM: Metres;
  readonly coarseLoweredSignedM: Metres;
  readonly errorBoundM: Metres;
  readonly overhangM: Metres;
  readonly cleftDepthM: Metres;
  readonly columnFace: number;
  readonly edgeM: Metres;
}

export interface WallPointAdapter {
  readonly id: number;
  readonly positionM: Vector3;
  readonly halfM: readonly [Metres, Metres, Metres];
  readonly radiusM: Metres;
  readonly sinkM: Metres;
  readonly bank: BankedSoilSample;
  readonly material: MaterialRow;
  readonly stone: ScreeStoneRecord;
}

export interface WallFaceBundle {
  readonly record: RockFaceRecord;
  readonly history: WorldRockHistory;
  readonly frame: WallFrame;
  readonly radiusM: Metres;
  readonly apron: ScreeApronSample;
}

export function wallFrameOnSphere(direction: readonly [number, number, number], normal: readonly [number, number, number], radiusM: Metres, heightM: Metres): WallFrame {
  const up = unit([direction[0], direction[1], direction[2]]);
  const horizX = normal[0] - dot(normal as Vector3, up) * up[0];
  const horizY = normal[1] - dot(normal as Vector3, up) * up[1];
  const horizZ = normal[2] - dot(normal as Vector3, up) * up[2];
  const horizLen = Math.hypot(horizX, horizY, horizZ);
  const outward = horizLen > 1e-4 ? unit([horizX, horizY, horizZ]) : across(up);
  const tangent = unit(cross(up, outward));
  const originM = scale(up, radiusM + heightM);
  return { originM, tangent, outward, up };
}

function hashSeedFromAddress(address: string, direction: readonly [number, number, number]): number {
  let acc = 2166136261 >>> 0;
  for (let i = 0; i < address.length; i++) {
    acc ^= address.charCodeAt(i);
    acc = Math.imul(acc, 16777619) >>> 0;
  }
  const quantized = [
    Math.round(direction[0] * 10000),
    Math.round(direction[1] * 10000),
    Math.round(direction[2] * 10000),
  ];
  for (const val of quantized) {
    acc ^= val | 0;
    acc = Math.imul(acc, 16777619) >>> 0;
  }
  return acc | 0;
}

export async function rockWallFromFaces(
  take: Take,
  asked: PlaceAsked,
  spot: Spot,
): Promise<Answer<WallFaceBundle>> {
  const groundFace = await atPlace(take, 'ground', asked);
  if (!groundFace.ok) return groundFace;
  const groundHere = groundFace.value.at(spot);
  if (!groundHere.ok) return groundHere;

  const crustFace = await atPlace(take, 'crust', asked);
  if (!crustFace.ok) return crustFace;
  const crustHere = crustFace.value.at(spot);
  if (!crustHere.ok) return crustHere;

  const substancesFace = await atPlace(take, 'substances', asked);
  if (!substancesFace.ok) return substancesFace;
  const substanceHere = substancesFace.value.at(spot);
  if (!substanceHere.ok) return substanceHere;

  const climateFace = await atPlace(take, 'climate', asked);
  if (!climateFace.ok) return climateFace;
  const climateHere = climateFace.value.at(spot);
  if (!climateHere.ok) return climateHere;

  const weatherFace = await atPlace(take, 'weather', asked);
  if (!weatherFace.ok) return weatherFace;
  const weatherHere = weatherFace.value.at(spot);
  if (!weatherHere.ok) return weatherHere;

  const ground = groundHere.value;
  const crust = crustHere.value;
  const substance = substanceHere.value;
  const climate = climateHere.value;
  const weather = weatherHere.value;

  const up = unit([spot.direction[0], spot.direction[1], spot.direction[2]]);
  const cosSlope = clamp(dot(unit([ground.normal[0], ground.normal[1], ground.normal[2]]), up), 0.05, 1);
  const slopeTan = Math.sqrt(Math.max(0, 1 - cosSlope * cosSlope)) / cosSlope;
  const incisionM = Math.max(0, ground.incisionM ?? 0);
  const wallHeightM = clamp(Math.max(12, incisionM, 45 * slopeTan + (crust.edge !== 'none' ? 35 : 0)), 8, 1200);
  const wallLengthM = clamp(wallHeightM * 4.5, 60, 4800);

  const history: WorldRockHistory = {
    heightM: ground.reliefM,
    wallHeightM,
    wallLengthM,
    slopeTan,
    looseM: Math.max(0, ground.looseM),
    incisionM,
    flowM3S: Math.max(0, ground.flowM3S ?? 0),
    edge: crust.edge,
    edgeM: Math.max(0, crust.edgeM),
    heatWm2: Math.max(0, crust.heatWm2),
    crustMyr: Math.max(0, crust.crustMyr),
    continental: crust.continental,
    nearVent: crust.nearVent,
    rockId: ground.rockId,
    minerals: substance.minerals,
    annualRainMYr: Math.max(0, climate.annualRainMYr),
    rainMmH: Math.max(0, weather.sky.precipitation.groundRateMmH),
    relativeHumidity: clamp(weather.relativeHumidity, 0, 1),
    wetShare: clamp(Math.max(substance.wet, climate.soilWetness * 0.5), 0, 1),
    kelvin: Math.max(30, substance.kelvin || climate.kelvin),
    snowCover: clamp(climate.snowCover, 0, 1),
    isSea: climate.isSea,
    seaLevelM: 0,
    windSpeedMS: Math.max(0, climate.windSpeedMS),
  };

  const seed = hashSeedFromAddress(asked.address, spot.direction);
  const built = rockFaceFromHistory(seed, asked.address, history);
  if (!built.ok) return failed(built.error as AnswerFault);

  const frame = wallFrameOnSphere(spot.direction, ground.normal, groundFace.value.radiusM + ground.figureRiseM, ground.reliefM);
  const apron = screeApronAt(built.value, 0, 2, spot.cellM);
  return succeeded({
    record: built.value,
    history,
    frame,
    radiusM: groundFace.value.radiusM,
    apron,
  });
}

const PATCH_MATERIAL_BY_ROCK: Readonly<Record<RockMaterialId, GroundEmitterInput['material']>> = {
  granite: 'granite',
  basalt: 'basalt',
  sandstone: 'redRock',
  slate: 'shale',
  shale: 'shale',
  ice: 'blueIce',
  limestone: 'limestone',
};

function patchMaterialOf(materialId: RockMaterialId, snowShare: number): GroundEmitterInput['material'] {
  if (snowShare > 0.5) return 'snow';
  return PATCH_MATERIAL_BY_ROCK[materialId];
}

export function wallSurfaceForPicture(
  record: RockFaceRecord,
  alongM: Metres,
  heightM: Metres,
  cellM: Metres,
  frame: WallFrame,
): WallSurfaceAdapter {
  const sample = rockWallSurfaceSampleAt(record, alongM, heightM, cellM);
  const material = seededWallRock(record);
  const pointM = add(
    add(add(frame.originM, scale(frame.tangent, alongM)), scale(frame.outward, sample.coarseLoweredOutM)),
    scale(frame.up, heightM),
  );
  const normal = unit(
    add(
      add(scale(frame.tangent, sample.normalLocal[0]), scale(frame.outward, sample.normalLocal[1])),
      scale(frame.up, sample.normalLocal[2]),
    ),
  );
  const edgeOpen = clamp(1 - sample.solid.edgeM / Math.max(0.06, 2 * cellM), 0, 1);
  const subStoneCover = rockSubpixelStoneCover(cellM, record.scree.totalStoneCover * sample.talusShare);
  const baseRough = clamp(
    0.72 * (1 - 0.55 * sample.weathering.wetShare) + 0.10 * edgeOpen - 0.12 * sample.weathering.snowShare,
    0.08,
    0.98,
  );
  const roughness = rockSubpixelRoughness(
    baseRough,
    cellM,
    record.strata.bedThicknessM,
    record.facets.roughM,
    record.facets.freshFacets,
    subStoneCover,
  );
  const snowShare = sample.weathering.snowShare;
  const lichenShare = sample.weathering.lichenShare;
  const rockShare = Math.max(0, 1 - snowShare - sample.talusShare * 0.6 - lichenShare * 0.4);
  const total = Math.max(1e-6, rockShare + snowShare + sample.talusShare * 0.6 + lichenShare * 0.4);
  const shares: Record<string, number> = {
    [record.materialId]: rockShare / total,
    ...(snowShare > 0 ? { snow: snowShare / total } : {}),
    ...(sample.talusShare > 0 ? { scree: (sample.talusShare * 0.6) / total } : {}),
    ...(lichenShare > 0 ? { 'grey lichen': (lichenShare * 0.4) / total } : {}),
  };

  const surface: SurfaceHere = {
    stuffId: record.materialId,
    recipe: material,
    normal,
    roughness,
    coveredM: Math.max(0.01, cellM),
    pointM,
    heightM: record.baseHeightM + heightM,
    source: 'ground',
    cause: {
      edge: edgeOpen,
      own: snowShare,
      up: dot(normal, frame.up),
      age: 1 - sample.solid.freshShare,
    },
    weather: { wet: sample.weathering.wetShare, kelvin: record.weathering.kelvin },
    groundFields: {
      shares,
      wet: sample.weathering.wetShare,
      kelvin: record.weathering.kelvin,
      pebbles: sample.talusShare,
      water: sample.weathering.shoreZone === 'submerged' ? 1 : sample.weathering.waterStreakShare * 0.35,
    },
  };

  const patch: GroundEmitterInput = {
    address: record.address,
    material: patchMaterialOf(record.materialId, snowShare),
    areaM2: Math.max(1e-4, cellM * cellM),
    temperatureK: record.weathering.kelvin,
    wetness: sample.weathering.wetShare,
    roughness,
    radioactiveCrust: record.materialId !== 'ice',
  };

  return { surface, patch, sample, material };
}

export function wallVolumeForPicture(
  record: RockFaceRecord,
  alongM: Metres,
  depthM: Metres,
  heightM: Metres,
  cellM: Metres,
): WallVolumeAdapter {
  const packed = packRockSolidRecord(record);
  const res = evalRockSolid([alongM, depthM, heightM], depthM, [0, 1, 0], cellM, packed);
  const surface = rockWallSurfaceSampleAt(record, alongM, heightM, cellM);
  return {
    signedDistanceM: res.distanceM,
    safeStepM: res.safeStepM,
    coarseLoweredSignedM: res.coarseLoweredDistanceM,
    errorBoundM: res.errorBoundM,
    overhangM: surface.weathering.overhangM,
    cleftDepthM: surface.cleftDepthM,
    columnFace: res.columnFace,
    edgeM: res.edgeM,
  };
}

export function wallPointsForPicture(
  record: RockFaceRecord,
  alongMinM: Metres,
  alongMaxM: Metres,
  awayMinM: Metres,
  awayMaxM: Metres,
  cellM: Metres,
  frame: WallFrame,
): readonly WallPointAdapter[] {
  const stones = screeStonesIn(record, alongMinM, alongMaxM, awayMinM, awayMaxM, cellM);
  const material = seededWallRock(record);
  const out: WallPointAdapter[] = [];
  for (const stone of stones) {
    const bank = bankedSoilAt(stones, stone.alongM, stone.awayM, [0, 1], record.scree.soilRiseShare);
    const localHeightM = stone.heightM - record.baseHeightM + bank.riseM;
    const positionM = add(
      add(add(frame.originM, scale(frame.tangent, stone.alongM)), scale(frame.outward, stone.awayM)),
      scale(frame.up, localHeightM),
    );
    out.push({
      id: stone.id,
      positionM,
      halfM: stone.halfM,
      radiusM: stone.radiusM,
      sinkM: stone.sinkM,
      bank,
      material,
      stone,
    });
  }
  return out;
}

export function screeMaterialFor(record: RockFaceRecord): Result<MaterialRow, { kind: 'outside-law'; law: string; says: string }> {
  if (!Number.isFinite(record.seed)) {
    return failed({ kind: 'outside-law', law: 'scree-material', says: 'Rock face seed must be finite.' });
  }
  return succeeded(KINDS.scree(record.seed));
}
