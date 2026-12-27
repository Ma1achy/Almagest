import { direction } from '../../core/math/cube';
import type { Vector3 } from '../../core/light/sunlight';
import { type Moment } from '../../universe/time/clock';
import {
  cloudKindCodeOf,
  cloudKindNameOf,
  precipitationCodeOf,
  precipitationKindOf,
  type PrecipitationKind,
} from './sky/clouds';
import { weatherAt } from './sky/column';
import {
  clamp01,
  clampValue,
  scaleHeightM,
  smoothRange,
} from './math';
import {
  withAir,
  type ClimateMean,
  type WeatherWorld,
} from './records';
import { failed, succeeded, type Result } from '../../core/result';
import type { WeatherError } from './faults';
import { activeStormsAt } from './sky/storms';
import { busingerDyerPsiM } from './sky/wind';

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

const CH_PRESSURE_ANOM = 0;
const CH_SURFACE_PRESSURE = 1;
const CH_SURFACE_TEMP = 2;
const CH_LAPSE = 3;
const CH_WIND_SFC_X = 4;
const CH_WIND_SFC_Y = 5;
const CH_WIND_SFC_Z = 6;
const CH_WIND_ALOFT_X = 7;
const CH_WIND_ALOFT_Y = 8;
const CH_WIND_ALOFT_Z = 9;
const CH_WIND_UP = 10;
const CH_RH = 11;
const CH_CLOUD_LOW = 12;
const CH_CLOUD_MID = 13;
const CH_CLOUD_HIGH = 14;
const CH_CLOUD_TOTAL = 15;
const CH_RAIN_MMH = 16;
const CH_LIGHTNING = 17;
const CH_DUST = 18;
const CH_FRONTAL_LIFT = 19;
const CH_USTAR = 20;
const CH_MIXED_DEPTH = 21;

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

export interface FastWeatherPoint {
  readonly pressurePa: number;
  readonly pressureAnomalyPa: number;
  readonly temperatureK: number;
  readonly relativeHumidity: number;
  readonly velocityMS: Vector3;
  readonly eastMS: number;
  readonly northMS: number;
  readonly upMS: number;
  readonly speedMS: number;
  readonly frictionSpeedMS: number;
  readonly roughnessM: number;
  readonly invObukhovM: number;
  readonly mixedDepthM: number;
  readonly cloudCoverLow: number;
  readonly cloudCoverMid: number;
  readonly cloudCoverHigh: number;
  readonly cloudCoverTotal: number;
  readonly dominantCloudKind: string;
  readonly rainRateMmH: number;
  readonly precipitationKind: PrecipitationKind;
  readonly lightningRatePerKm2H: number;
  readonly dustOpticalDepth: number;
  readonly frontalLift: number;
  readonly visibilityM: number;
}

export interface WeatherExplanation {
  readonly momentTicks: string;
  readonly altitudeM: number;
  readonly temperatureK: number;
  readonly pressurePa: number;
  readonly windSpeedMS: number;
  readonly windEastMS: number;
  readonly windNorthMS: number;
  readonly relativeHumidity: number;
  readonly cloudCoverTotal: number;
  readonly dominantCloudKind: string;
  readonly precipitationKind: PrecipitationKind;
  readonly rainRateMmH: number;
  readonly lightningRatePerKm2H: number;
  readonly dustOpticalDepth: number;
  readonly nearestStormName: string | null;
  readonly reasons: readonly string[];
  readonly activePhenomena: readonly string[];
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

function fastBoundaryLayerRatio(
  altitudeM: number,
  frictionSpeedMS: number,
  roughnessM: number,
  invObukhovM: number,
  mixedDepthM: number,
): number {
  const surfaceTop = mixedDepthM * 0.1 > 15 ? mixedDepthM * 0.1 : 15;
  const invSpan = 1 / (mixedDepthM - surfaceTop > 10 ? mixedDepthM - surfaceTop : 10);
  const scale = frictionSpeedMS / 0.4;

  const y10 = 10 < surfaceTop ? (10 > roughnessM ? 10 : roughnessM) : surfaceTop;
  let u10 = scale * Math.max(Math.log((y10 + roughnessM) / roughnessM) - busingerDyerPsiM(y10, invObukhovM), 0);
  if (10 > surfaceTop) {
    const q10 = Math.min((10 - surfaceTop) * invSpan, 1);
    u10 += scale * 0.315 * (1 - (1 - q10) * (1 - q10));
  }

  const y = altitudeM < surfaceTop ? (altitudeM > roughnessM ? altitudeM : roughnessM) : surfaceTop;
  let uz = scale * Math.max(Math.log((y + roughnessM) / roughnessM) - busingerDyerPsiM(y, invObukhovM), 0);
  if (altitudeM > surfaceTop) {
    const qz = Math.min((altitudeM - surfaceTop) * invSpan, 1);
    uz += scale * 0.315 * (1 - (1 - qz) * (1 - qz));
  }
  return uz / (u10 > 1e-4 ? u10 : 1e-4);
}

export function sampleWeatherTile(
  tile: WeatherTile,
  world: WeatherWorld,
  dir: Vector3,
  altitudeM: number,
): Result<FastWeatherPoint, WeatherError> {
  const rawX = dir[0];
  const rawY = dir[1];
  const rawZ = dir[2];
  if (!Number.isFinite(rawX) || !Number.isFinite(rawY) || !Number.isFinite(rawZ)) {
    return failed({ kind: 'invalid-direction', length: NaN });
  }
  const len = Math.sqrt(rawX * rawX + rawY * rawY + rawZ * rawZ);
  if (!(len > 1e-6)) {
    return failed({ kind: 'invalid-direction', length: len });
  }
  if (!(altitudeM >= 0 && Number.isFinite(altitudeM))) {
    return failed({ kind: 'invalid-altitude', altitudeM });
  }

  const invLen = 1 / len;
  const dx = rawX * invLen;
  const dy = rawY * invLen;
  const dz = rawZ * invLen;

  const ax = dx < 0 ? -dx : dx;
  const ay = dy < 0 ? -dy : dy;
  const az = dz < 0 ? -dz : dz;
  let face: number;
  let u: number;
  let v: number;
  if (ax >= ay && ax >= az) {
    face = dx < 0 ? 1 : 0;
    u = dy / ax;
    v = dz / ax;
  } else if (ay >= az) {
    face = dy < 0 ? 3 : 2;
    u = dz / ay;
    v = dx / ay;
  } else {
    face = dz < 0 ? 5 : 4;
    u = dx / az;
    v = dy / az;
  }

  let fi = 0;
  if (tile.faceCount === 6) {
    fi = face;
  } else {
    if (face !== tile.face || u < tile.uMin - 1e-6 || u > tile.uMax + 1e-6 || v < tile.vMin - 1e-6 || v > tile.vMax + 1e-6) {
      return failed({ kind: 'invalid-tile', reason: `direction on face ${face} (${u.toFixed(3)}, ${v.toFixed(3)}) outside tile` });
    }
  }

  const cells = tile.cells;
  const width = cells + 1;
  const fu = clampValue(((u - tile.uMin) / (tile.uMax - tile.uMin)) * cells, 0, cells);
  const fv = clampValue(((v - tile.vMin) / (tile.vMax - tile.vMin)) * cells, 0, cells);
  const i0 = Math.min(Math.floor(fu), cells - 1);
  const j0 = Math.min(Math.floor(fv), cells - 1);
  const px = fu - i0;
  const py = fv - j0;
  const w00 = (1 - px) * (1 - py);
  const w10 = px * (1 - py);
  const w01 = (1 - px) * py;
  const w11 = px * py;

  const n00 = (fi * width + j0) * width + i0;
  const n10 = n00 + 1;
  const n01 = n00 + width;
  const n11 = n01 + 1;
  const o00 = n00 * TILE_CHANNELS;
  const o10 = n10 * TILE_CHANNELS;
  const o01 = n01 * TILE_CHANNELS;
  const o11 = n11 * TILE_CHANNELS;
  const buf = tile.data;

  const pressureAnomalyPa = w00 * buf[o00 + CH_PRESSURE_ANOM]! + w10 * buf[o10 + CH_PRESSURE_ANOM]! + w01 * buf[o01 + CH_PRESSURE_ANOM]! + w11 * buf[o11 + CH_PRESSURE_ANOM]!;
  const surfacePressurePa = w00 * buf[o00 + CH_SURFACE_PRESSURE]! + w10 * buf[o10 + CH_SURFACE_PRESSURE]! + w01 * buf[o01 + CH_SURFACE_PRESSURE]! + w11 * buf[o11 + CH_SURFACE_PRESSURE]!;
  const surfaceTempK = w00 * buf[o00 + CH_SURFACE_TEMP]! + w10 * buf[o10 + CH_SURFACE_TEMP]! + w01 * buf[o01 + CH_SURFACE_TEMP]! + w11 * buf[o11 + CH_SURFACE_TEMP]!;
  const lapseKM = w00 * buf[o00 + CH_LAPSE]! + w10 * buf[o10 + CH_LAPSE]! + w01 * buf[o01 + CH_LAPSE]! + w11 * buf[o11 + CH_LAPSE]!;
  const sfcVx = w00 * buf[o00 + CH_WIND_SFC_X]! + w10 * buf[o10 + CH_WIND_SFC_X]! + w01 * buf[o01 + CH_WIND_SFC_X]! + w11 * buf[o11 + CH_WIND_SFC_X]!;
  const sfcVy = w00 * buf[o00 + CH_WIND_SFC_Y]! + w10 * buf[o10 + CH_WIND_SFC_Y]! + w01 * buf[o01 + CH_WIND_SFC_Y]! + w11 * buf[o11 + CH_WIND_SFC_Y]!;
  const sfcVz = w00 * buf[o00 + CH_WIND_SFC_Z]! + w10 * buf[o10 + CH_WIND_SFC_Z]! + w01 * buf[o01 + CH_WIND_SFC_Z]! + w11 * buf[o11 + CH_WIND_SFC_Z]!;
  const aloftVx = w00 * buf[o00 + CH_WIND_ALOFT_X]! + w10 * buf[o10 + CH_WIND_ALOFT_X]! + w01 * buf[o01 + CH_WIND_ALOFT_X]! + w11 * buf[o11 + CH_WIND_ALOFT_X]!;
  const aloftVy = w00 * buf[o00 + CH_WIND_ALOFT_Y]! + w10 * buf[o10 + CH_WIND_ALOFT_Y]! + w01 * buf[o01 + CH_WIND_ALOFT_Y]! + w11 * buf[o11 + CH_WIND_ALOFT_Y]!;
  const aloftVz = w00 * buf[o00 + CH_WIND_ALOFT_Z]! + w10 * buf[o10 + CH_WIND_ALOFT_Z]! + w01 * buf[o01 + CH_WIND_ALOFT_Z]! + w11 * buf[o11 + CH_WIND_ALOFT_Z]!;
  const upMS = w00 * buf[o00 + CH_WIND_UP]! + w10 * buf[o10 + CH_WIND_UP]! + w01 * buf[o01 + CH_WIND_UP]! + w11 * buf[o11 + CH_WIND_UP]!;
  const sfcRh = w00 * buf[o00 + CH_RH]! + w10 * buf[o10 + CH_RH]! + w01 * buf[o01 + CH_RH]! + w11 * buf[o11 + CH_RH]!;
  const cloudCoverLow = w00 * buf[o00 + CH_CLOUD_LOW]! + w10 * buf[o10 + CH_CLOUD_LOW]! + w01 * buf[o01 + CH_CLOUD_LOW]! + w11 * buf[o11 + CH_CLOUD_LOW]!;
  const cloudCoverMid = w00 * buf[o00 + CH_CLOUD_MID]! + w10 * buf[o10 + CH_CLOUD_MID]! + w01 * buf[o01 + CH_CLOUD_MID]! + w11 * buf[o11 + CH_CLOUD_MID]!;
  const cloudCoverHigh = w00 * buf[o00 + CH_CLOUD_HIGH]! + w10 * buf[o10 + CH_CLOUD_HIGH]! + w01 * buf[o01 + CH_CLOUD_HIGH]! + w11 * buf[o11 + CH_CLOUD_HIGH]!;
  const cloudCoverTotal = w00 * buf[o00 + CH_CLOUD_TOTAL]! + w10 * buf[o10 + CH_CLOUD_TOTAL]! + w01 * buf[o01 + CH_CLOUD_TOTAL]! + w11 * buf[o11 + CH_CLOUD_TOTAL]!;
  const rainRateMmH = w00 * buf[o00 + CH_RAIN_MMH]! + w10 * buf[o10 + CH_RAIN_MMH]! + w01 * buf[o01 + CH_RAIN_MMH]! + w11 * buf[o11 + CH_RAIN_MMH]!;
  const lightningRatePerKm2H = w00 * buf[o00 + CH_LIGHTNING]! + w10 * buf[o10 + CH_LIGHTNING]! + w01 * buf[o01 + CH_LIGHTNING]! + w11 * buf[o11 + CH_LIGHTNING]!;
  const dustOpticalDepth = w00 * buf[o00 + CH_DUST]! + w10 * buf[o10 + CH_DUST]! + w01 * buf[o01 + CH_DUST]! + w11 * buf[o11 + CH_DUST]!;
  const frontalLift = w00 * buf[o00 + CH_FRONTAL_LIFT]! + w10 * buf[o10 + CH_FRONTAL_LIFT]! + w01 * buf[o01 + CH_FRONTAL_LIFT]! + w11 * buf[o11 + CH_FRONTAL_LIFT]!;
  const frictionSpeedMS = w00 * buf[o00 + CH_USTAR]! + w10 * buf[o10 + CH_USTAR]! + w01 * buf[o01 + CH_USTAR]! + w11 * buf[o11 + CH_USTAR]!;
  const mixedDepthM = w00 * buf[o00 + CH_MIXED_DEPTH]! + w10 * buf[o10 + CH_MIXED_DEPTH]! + w01 * buf[o01 + CH_MIXED_DEPTH]! + w11 * buf[o11 + CH_MIXED_DEPTH]!;

  const roughnessM = w00 * tile.roughnessM[n00]! + w10 * tile.roughnessM[n10]! + w01 * tile.roughnessM[n01]! + w11 * tile.roughnessM[n11]!;
  const invObukhovM = w00 * tile.invObukhovM[n00]! + w10 * tile.invObukhovM[n10]! + w01 * tile.invObukhovM[n01]! + w11 * tile.invObukhovM[n11]!;
  const visibilityM = w00 * tile.visibilityM[n00]! + w10 * tile.visibilityM[n10]! + w01 * tile.visibilityM[n01]! + w11 * tile.visibilityM[n11]!;

  const nearestNode = px < 0.5 ? (py < 0.5 ? n00 : n01) : (py < 0.5 ? n10 : n11);
  const dominantCloudKind = cloudKindNameOf(tile.cloudKindCodes[nearestNode]!);
  const precipitationKind = precipitationKindOf(tile.rainKindCodes[nearestNode]!);

  const temperatureK = Math.max(0.5 * world.meanTemperatureK, surfaceTempK - lapseKM * altitudeM);
  const avgTempK = 0.5 * (surfaceTempK + temperatureK);
  const pressurePa = surfacePressurePa * Math.exp(-altitudeM / Math.max(scaleHeightM(world, avgTempK), 100));
  const aloftRefAltM = world.giant ? 15000 : 6000;
  const aloftBlend = clamp01(altitudeM / aloftRefAltM);

  const safeMixed = mixedDepthM > 100 ? mixedDepthM : 100;
  const blScale = altitudeM < safeMixed
    ? fastBoundaryLayerRatio(altitudeM, frictionSpeedMS > 0.01 ? frictionSpeedMS : 0.01, roughnessM > 1e-4 ? roughnessM : 1e-4, invObukhovM, safeMixed)
    : 1;
  const ekmanTurn = -0.31 * clamp01(altitudeM / safeMixed) * Math.sign(world.sky.spinWay * dz) * smoothRange(0, 0.15, az);
  const cosE = Math.cos(ekmanTurn);
  const sinE = Math.sin(ekmanTurn);
  const cx = dy * sfcVz - dz * sfcVy;
  const cy = dz * sfcVx - dx * sfcVz;
  const cz = dx * sfcVy - dy * sfcVx;
  const lowVx = blScale * (sfcVx * cosE + cx * sinE);
  const lowVy = blScale * (sfcVy * cosE + cy * sinE);
  const lowVz = blScale * (sfcVz * cosE + cz * sinE);

  let vx = lowVx + (aloftVx - lowVx) * aloftBlend;
  let vy = lowVy + (aloftVy - lowVy) * aloftBlend;
  let vz = lowVz + (aloftVz - lowVz) * aloftBlend;
  const radial = vx * dx + vy * dy + vz * dz;
  vx = vx - radial * dx + upMS * dx;
  vy = vy - radial * dy + upMS * dy;
  vz = vz - radial * dz + upMS * dz;

  const horiz = Math.sqrt(dx * dx + dy * dy);
  const ex = horiz > 1e-6 ? -dy / horiz : 0;
  const ey = horiz > 1e-6 ? dx / horiz : 1;
  const nx = dy * 0 - dz * ey;
  const ny = dz * ex - dx * 0;
  const nz = dx * ey - dy * ex;
  const eastMS = vx * ex + vy * ey;
  const northMS = vx * nx + vy * ny + vz * nz;
  const rhExp = Math.exp(-altitudeM / 12000);
  const relativeHumidity = clamp01(sfcRh * rhExp + 0.35 * (1 - rhExp) * cloudCoverMid);

  return succeeded({
    pressurePa,
    pressureAnomalyPa,
    temperatureK,
    relativeHumidity,
    velocityMS: [vx, vy, vz],
    eastMS,
    northMS,
    upMS,
    speedMS: Math.sqrt(eastMS * eastMS + northMS * northMS + upMS * upMS),
    frictionSpeedMS,
    roughnessM,
    invObukhovM,
    mixedDepthM,
    cloudCoverLow,
    cloudCoverMid,
    cloudCoverHigh,
    cloudCoverTotal,
    dominantCloudKind,
    rainRateMmH,
    precipitationKind,
    lightningRatePerKm2H,
    dustOpticalDepth,
    frontalLift,
    visibilityM,
  });
}

export function explainWeatherAt(
  world: WeatherWorld,
  climate: ClimateMean,
  dir: Vector3,
  altitudeM: number,
  moment: Moment,
): Result<WeatherExplanation, WeatherError> {
  const sampleRes = weatherAt(world, climate, dir, altitudeM, moment);
  if (!sampleRes.ok) return sampleRes;
  const s = sampleRes.value;
  return succeeded({
    momentTicks: String(moment),
    altitudeM: s.altitudeM,
    temperatureK: s.temperatureK,
    pressurePa: s.pressurePa,
    windSpeedMS: s.wind.speedMS,
    windEastMS: s.wind.eastMS,
    windNorthMS: s.wind.northMS,
    relativeHumidity: s.relativeHumidity,
    cloudCoverTotal: s.sky.cloudCoverTotal,
    dominantCloudKind: s.sky.dominantCloudKind,
    precipitationKind: s.sky.precipitation.kind,
    rainRateMmH: s.sky.precipitation.groundRateMmH,
    lightningRatePerKm2H: s.sky.storm.flashRatePerKm2H,
    dustOpticalDepth: s.sky.dust.opticalDepth,
    nearestStormName: s.nearestStorm ? s.nearestStorm.name : null,
    reasons: s.reasons,
    activePhenomena: s.sky.activePhenomena,
  });
}
