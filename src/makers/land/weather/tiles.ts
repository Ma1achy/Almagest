import { direction } from '../../../core/math/geometry/cube';
import type { Moment } from '../../../universe/time/clock';
import { failed, succeeded, type Result } from '../../../core/result';
import type { WeatherError } from './faults';
import { withAir, type ClimateMean, type WeatherWorld } from './records';
import { cloudKindCodeOf, precipitationCodeOf } from './sky/cloud-kinds';
import { weatherAt } from './sky/column';
import { activeStormsAt } from './sky/storms';

export type WeatherLevel = 'globe' | 'region' | 'place';

export type WeatherTileSpec =
  | { readonly level: 'globe'; readonly cellsPerFace?: number }
  | {
    readonly level: 'region' | 'place';
    readonly face: number;
    readonly lodLevel: number;
    readonly tileX: number;
    readonly tileY: number;
    readonly cellsPerSide?: number;
  };

export const TILE_CHANNELS = 22;

export const CH_PRESSURE_ANOM = 0;
export const CH_SURFACE_PRESSURE = 1;
export const CH_SURFACE_TEMP = 2;
export const CH_LAPSE = 3;
export const CH_WIND_SFC_X = 4;
export const CH_WIND_SFC_Y = 5;
export const CH_WIND_SFC_Z = 6;
export const CH_WIND_ALOFT_X = 7;
export const CH_WIND_ALOFT_Y = 8;
export const CH_WIND_ALOFT_Z = 9;
export const CH_WIND_UP = 10;
export const CH_RH = 11;
export const CH_CLOUD_LOW = 12;
export const CH_CLOUD_MID = 13;
export const CH_CLOUD_HIGH = 14;
export const CH_CLOUD_TOTAL = 15;
export const CH_RAIN_MMH = 16;
export const CH_LIGHTNING = 17;
export const CH_DUST = 18;
export const CH_FRONTAL_LIFT = 19;
export const CH_USTAR = 20;
export const CH_MIXED_DEPTH = 21;

export interface WeatherTile {
  readonly level: WeatherLevel;
  readonly moment: Moment;
  readonly face: number;
  readonly uMin: number;
  readonly uMax: number;
  readonly vMin: number;
  readonly vMax: number;
  readonly cells: number;
  readonly faceCount: number;
  readonly data: Float32Array;
  readonly cloudKindCodes: Uint8Array;
  readonly rainKindCodes: Uint8Array;
  readonly roughnessM: Float32Array;
  readonly invObukhovM: Float32Array;
  readonly visibilityM: Float32Array;
  readonly nodeCount: number;
}

function defaultCells(level: WeatherLevel): number {
  if (level === 'globe') return 16;
  if (level === 'region') return 12;
  return 16;
}

function detailForLevel(level: WeatherLevel): number {
  if (level === 'globe') return 40000;
  if (level === 'region') return 2000;
  return 30;
}

export function buildWeatherTile(
  world: WeatherWorld,
  climate: ClimateMean,
  spec: WeatherTileSpec,
  moment: Moment,
): Result<WeatherTile, WeatherError> {
  const checkedWorld = withAir(world);
  if (!checkedWorld.ok) return checkedWorld;

  const stormsRes = activeStormsAt(world, climate, moment);
  if (!stormsRes.ok) return stormsRes;
  const storms = stormsRes.value;

  let faceCount = 1;
  let faceStart = 0;
  let uMin = -1;
  let uMax = 1;
  let vMin = -1;
  let vMax = 1;
  let cells = defaultCells(spec.level);

  if (spec.level === 'globe') {
    faceCount = 6;
    faceStart = 0;
    cells = spec.cellsPerFace ?? defaultCells('globe');
  } else {
    if (!Number.isInteger(spec.face) || spec.face < 0 || spec.face > 5) {
      return failed({ kind: 'invalid-tile', reason: `face must be 0..5, got ${spec.face}` });
    }
    if (!Number.isInteger(spec.lodLevel) || spec.lodLevel < 0 || spec.lodLevel > 20) {
      return failed({ kind: 'invalid-tile', reason: `lodLevel out of range: ${spec.lodLevel}` });
    }
    const sideCount = 2 ** spec.lodLevel;
    if (!Number.isInteger(spec.tileX) || spec.tileX < 0 || spec.tileX >= sideCount
      || !Number.isInteger(spec.tileY) || spec.tileY < 0 || spec.tileY >= sideCount) {
      return failed({ kind: 'invalid-tile', reason: `tile (${spec.tileX}, ${spec.tileY}) out of 0..${sideCount - 1}` });
    }
    faceStart = spec.face;
    const step = 2 / sideCount;
    uMin = -1 + spec.tileX * step;
    uMax = uMin + step;
    vMin = -1 + spec.tileY * step;
    vMax = vMin + step;
    cells = spec.cellsPerSide ?? defaultCells(spec.level);
  }

  if (!Number.isInteger(cells) || cells < 2 || cells > 128) {
    return failed({ kind: 'invalid-tile', reason: `cells must be 2..128, got ${cells}` });
  }

  const width = cells + 1;
  const nodesPerFace = width * width;
  const totalNodes = faceCount * nodesPerFace;
  const data = new Float32Array(totalNodes * TILE_CHANNELS);
  const cloudKindCodes = new Uint8Array(totalNodes);
  const rainKindCodes = new Uint8Array(totalNodes);
  const roughnessM = new Float32Array(totalNodes);
  const invObukhovM = new Float32Array(totalNodes);
  const visibilityM = new Float32Array(totalNodes);

  const detailM = detailForLevel(spec.level);
  const aloftRefAltM = world.giant ? 15000 : 6000;
  const includeGusts = spec.level === 'place';

  for (let fi = 0; fi < faceCount; fi++) {
    const face = faceStart + fi;
    for (let j = 0; j <= cells; j++) {
      const v = vMin + ((vMax - vMin) * j) / cells;
      for (let i = 0; i <= cells; i++) {
        const u = uMin + ((uMax - uMin) * i) / cells;
        const dir = direction(face, u, v);
        const sfcRes = weatherAt(world, climate, dir, 10, moment, { detailM, includeGusts, storms });
        if (!sfcRes.ok) return sfcRes;
        const aloftRes = weatherAt(world, climate, dir, aloftRefAltM, moment, {
          detailM,
          includeGusts: false,
          storms,
        });
        if (!aloftRes.ok) return aloftRes;

        const sfc = sfcRes.value;
        const aloft = aloftRes.value;
        const nodeIdx = (fi * width + j) * width + i;
        const offset = nodeIdx * TILE_CHANNELS;
        const lapseKM = (sfc.surfaceTemperatureK - aloft.temperatureK) / aloftRefAltM;

        data[offset + CH_PRESSURE_ANOM] = sfc.pressureAnomalyPa;
        data[offset + CH_SURFACE_PRESSURE] = sfc.surfacePressurePa;
        data[offset + CH_SURFACE_TEMP] = sfc.surfaceTemperatureK;
        data[offset + CH_LAPSE] = lapseKM;
        data[offset + CH_WIND_SFC_X] = sfc.wind.velocityMS[0];
        data[offset + CH_WIND_SFC_Y] = sfc.wind.velocityMS[1];
        data[offset + CH_WIND_SFC_Z] = sfc.wind.velocityMS[2];
        data[offset + CH_WIND_ALOFT_X] = aloft.wind.meanMS[0];
        data[offset + CH_WIND_ALOFT_Y] = aloft.wind.meanMS[1];
        data[offset + CH_WIND_ALOFT_Z] = aloft.wind.meanMS[2];
        data[offset + CH_WIND_UP] = sfc.wind.upMS;
        data[offset + CH_RH] = sfc.relativeHumidity;
        data[offset + CH_CLOUD_LOW] = sfc.sky.cloudCoverLow;
        data[offset + CH_CLOUD_MID] = sfc.sky.cloudCoverMid;
        data[offset + CH_CLOUD_HIGH] = sfc.sky.cloudCoverHigh;
        data[offset + CH_CLOUD_TOTAL] = sfc.sky.cloudCoverTotal;
        data[offset + CH_RAIN_MMH] = sfc.sky.precipitation.groundRateMmH;
        data[offset + CH_LIGHTNING] = sfc.sky.storm.flashRatePerKm2H;
        data[offset + CH_DUST] = sfc.sky.dust.opticalDepth;
        data[offset + CH_FRONTAL_LIFT] = sfc.frontalLift;
        data[offset + CH_USTAR] = sfc.wind.frictionSpeedMS;
        data[offset + CH_MIXED_DEPTH] = sfc.wind.mixedDepthM;

        cloudKindCodes[nodeIdx] = cloudKindCodeOf(sfc.sky.dominantCloudKind);
        rainKindCodes[nodeIdx] = precipitationCodeOf(sfc.sky.precipitation.kind);
        roughnessM[nodeIdx] = sfc.wind.roughnessM;
        invObukhovM[nodeIdx] = sfc.wind.invObukhovM;
        visibilityM[nodeIdx] = sfc.sky.visibilityM;
      }
    }
  }

  return succeeded({
    level: spec.level,
    moment,
    face: faceStart,
    uMin,
    uMax,
    vMin,
    vMax,
    cells,
    faceCount,
    data,
    cloudKindCodes,
    rainKindCodes,
    roughnessM,
    invObukhovM,
    visibilityM,
    nodeCount: totalNodes,
  });
}
