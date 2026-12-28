import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { Moment } from '../../../universe/time/clock';
import { failed, succeeded, type Result } from '../../../core/result';
import type { WeatherError } from './faults';
import { clamp01, clampValue, scaleHeightM, smoothRange } from './math';
import type { ClimateMean, WeatherWorld } from './records';
import { cloudKindNameOf, precipitationKindOf, type PrecipitationKind } from './sky/cloud-kinds';
import { weatherAt } from './sky/column';
import { busingerDyerPsiM } from './sky/gusts';
import {
  CH_CLOUD_HIGH,
  CH_CLOUD_LOW,
  CH_CLOUD_MID,
  CH_CLOUD_TOTAL,
  CH_DUST,
  CH_FRONTAL_LIFT,
  CH_LAPSE,
  CH_LIGHTNING,
  CH_MIXED_DEPTH,
  CH_PRESSURE_ANOM,
  CH_RAIN_MMH,
  CH_RH,
  CH_SURFACE_PRESSURE,
  CH_SURFACE_TEMP,
  CH_USTAR,
  CH_WIND_ALOFT_X,
  CH_WIND_ALOFT_Y,
  CH_WIND_ALOFT_Z,
  CH_WIND_SFC_X,
  CH_WIND_SFC_Y,
  CH_WIND_SFC_Z,
  CH_WIND_UP,
  TILE_CHANNELS,
  type WeatherTile,
} from './tiles';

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
  if (!(len > 1e-6)) return failed({ kind: 'invalid-direction', length: len });
  if (!(altitudeM >= 0 && Number.isFinite(altitudeM))) return failed({ kind: 'invalid-altitude', altitudeM });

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
  } else if (face !== tile.face || u < tile.uMin - 1e-6 || u > tile.uMax + 1e-6 || v < tile.vMin - 1e-6 || v > tile.vMax + 1e-6) {
    return failed({ kind: 'invalid-tile', reason: `direction on face ${face} (${u.toFixed(3)}, ${v.toFixed(3)}) outside tile` });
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
  const lerp = (ch: number) => w00 * buf[o00 + ch]! + w10 * buf[o10 + ch]! + w01 * buf[o01 + ch]! + w11 * buf[o11 + ch]!;

  const pressureAnomalyPa = lerp(CH_PRESSURE_ANOM);
  const surfacePressurePa = lerp(CH_SURFACE_PRESSURE);
  const surfaceTempK = lerp(CH_SURFACE_TEMP);
  const lapseKM = lerp(CH_LAPSE);
  const sfcVx = lerp(CH_WIND_SFC_X);
  const sfcVy = lerp(CH_WIND_SFC_Y);
  const sfcVz = lerp(CH_WIND_SFC_Z);
  const aloftVx = lerp(CH_WIND_ALOFT_X);
  const aloftVy = lerp(CH_WIND_ALOFT_Y);
  const aloftVz = lerp(CH_WIND_ALOFT_Z);
  const upMS = lerp(CH_WIND_UP);
  const sfcRh = lerp(CH_RH);
  const cloudCoverLow = lerp(CH_CLOUD_LOW);
  const cloudCoverMid = lerp(CH_CLOUD_MID);
  const cloudCoverHigh = lerp(CH_CLOUD_HIGH);
  const cloudCoverTotal = lerp(CH_CLOUD_TOTAL);
  const rainRateMmH = lerp(CH_RAIN_MMH);
  const lightningRatePerKm2H = lerp(CH_LIGHTNING);
  const dustOpticalDepth = lerp(CH_DUST);
  const frontalLift = lerp(CH_FRONTAL_LIFT);
  const frictionSpeedMS = lerp(CH_USTAR);
  const mixedDepthM = lerp(CH_MIXED_DEPTH);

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
  const nx = -dz * ey;
  const ny = dz * ex;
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
