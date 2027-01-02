import { seasonalJetFactor } from '../sun';

import {
  dryLapseRateKM,
  iceSaturationVapourPressurePa,
  lerpValue,
  moistLapseRateKM,
  saturationMixingRatio,
  saturationVapourPressurePa,
  smoothRange,
} from '../math';
import { peakJetMS } from './stratosphere';
import { specificGasConstant, type WeatherWorld } from '../records';
import type { ParcelLift, VerticalColumnArrays } from './cloud-kinds';

const COLUMN_LEVELS = 32;

export function liftParcel(
  world: WeatherWorld,
  heightsM: Float64Array,
  temperatureK: Float64Array,
  pressurePa: Float64Array,
  mixingRatio: Float64Array,
  extraWarmthK: number,
): ParcelLift {
  let parcelT = temperatureK[0]! + extraWarmthK;
  const qStart = mixingRatio[0]!;
  let parcelQ = qStart;
  let saturated = false;
  let lclM = -1;
  let lfcM = -1;
  let elM = 0;
  let baseTemperatureK = parcelT;
  let capeJKg = 0;
  let cinJKg = 0;
  let freezingLevelM = -1;
  let glaciationLevelM = -1;
  let runBuoyancy = 0;
  const rvOverRd = world.vapour.gasConstantJKgK / specificGasConstant(world);

  for (let k = 1; k < heightsM.length; k++) {
    const dzM = heightsM[k]! - heightsM[k - 1]!;
    const gamma = saturated ? moistLapseRateKM(world, parcelT, pressurePa[k]!) : dryLapseRateKM(world);
    parcelT -= gamma * dzM;
    const qs = saturationMixingRatio(world, parcelT, pressurePa[k]!);
    if (!saturated && qs <= qStart) {
      saturated = true;
      lclM = heightsM[k]!;
      baseTemperatureK = parcelT;
    }
    if (saturated) parcelQ = qs;

    const virtualFactor = 0.61 * (rvOverRd / 1.608);
    const parcelTv = parcelT * (1 + virtualFactor * parcelQ);
    const envTv = temperatureK[k]! * (1 + virtualFactor * mixingRatio[k]!);
    const buoyancy = world.gravityMS2 * ((parcelTv - envTv) / Math.max(envTv, 25)) * dzM;

    if (parcelT < world.vapour.triplePointK && freezingLevelM < 0) freezingLevelM = heightsM[k]!;
    if (parcelT < world.vapour.triplePointK - 38 && glaciationLevelM < 0) glaciationLevelM = heightsM[k]!;

    if (saturated) {
      if (buoyancy > 0) {
        if (runBuoyancy <= 0 && capeJKg < 1) lfcM = heightsM[k]!;
        runBuoyancy += buoyancy;
        capeJKg += buoyancy;
        elM = heightsM[k]!;
      } else if (capeJKg < 1) {
        cinJKg -= buoyancy;
      } else {
        runBuoyancy += buoyancy;
        if (runBuoyancy < -0.35 * capeJKg) break;
      }
    } else if (buoyancy < 0) {
      cinJKg -= buoyancy;
    }
  }

  return {
    lclM,
    lfcM,
    equilibriumM: elM,
    capeJKg,
    cinJKg,
    baseTemperatureK,
    freezingLevelM,
    glaciationLevelM,
  };
}

export interface VerticalColumnSpec {
  readonly world: WeatherWorld;
  readonly altitudeM: number;
  readonly tropoM: number;
  readonly depthScale: number;
  readonly sinLat: number;
  readonly absLatDeg: number;
  readonly hemisphereSinDeclination: number;
  readonly surfacePressurePa: number;
  readonly surfaceTemperatureK: number;
  readonly surfaceRh: number;
  readonly q0: number;
  readonly mixedDepthM: number;
  readonly sink: number;
  readonly inversionLidM: number;
  readonly inversionJumpK: number;
  readonly nightChillK: number;
  readonly coldPoolDepthM: number;
  readonly itcz: number;
  readonly moisture: {
    readonly mid: number;
    readonly midBaseM: number;
    readonly midDepthM: number;
    readonly high: number;
    readonly highBaseM: number;
    readonly highDepthM: number;
    readonly frontalLift: number;
    readonly frontalBaseM: number;
    readonly frontalTopM: number;
  };
  readonly u10: number;
  readonly v10: number;
}

export function buildVerticalColumn(spec: VerticalColumnSpec): VerticalColumnArrays {
  const { world, tropoM, depthScale, sinLat, absLatDeg, mixedDepthM, sink, inversionLidM, inversionJumpK, moisture } = spec;
  const heightsM = new Float64Array(COLUMN_LEVELS);
  const temperatureK = new Float64Array(COLUMN_LEVELS);
  const pressurePa = new Float64Array(COLUMN_LEVELS);
  const mixingRatio = new Float64Array(COLUMN_LEVELS);
  const relativeHumidity = new Float64Array(COLUMN_LEVELS);
  const windEastMS = new Float64Array(COLUMN_LEVELS);
  const windNorthMS = new Float64Array(COLUMN_LEVELS);
  const verticalWindMS = new Float64Array(COLUMN_LEVELS);

  const colTopM = Math.max(1.25 * tropoM, spec.altitudeM + 1000);
  const rDry = specificGasConstant(world);
  const dryGamma = dryLapseRateKM(world);
  const belt = smoothRange(22, 34, absLatDeg) * smoothRange(78, 62, absLatDeg);
  const jetZonal = lerpValue(-6, peakJetMS(world), belt) * seasonalJetFactor(spec.hemisphereSinDeclination) * Math.sqrt(Math.max(0, 1 - sinLat * sinLat));

  let pRun = spec.surfacePressurePa;
  let envTemp = spec.surfaceTemperatureK - dryGamma * mixedDepthM;
  let prevZ = 0;

  for (let k = 0; k < COLUMN_LEVELS; k++) {
    const frac = k / (COLUMN_LEVELS - 1);
    const z = colTopM * frac * Math.sqrt(frac);
    const dz = z - prevZ;
    prevZ = z;
    heightsM[k] = z;

    const prevT = k === 0 ? spec.surfaceTemperatureK : temperatureK[k - 1]!;
    pRun *= Math.exp((-dz * world.gravityMS2) / (rDry * Math.max(prevT, 25)));
    pressurePa[k] = pRun;

    let ti: number;
    if (z <= mixedDepthM) {
      ti = spec.surfaceTemperatureK - dryGamma * z;
    } else {
      const aboveM = Math.min(dz, z - mixedDepthM);
      const ml = moistLapseRateKM(world, envTemp, pRun);
      const lapseHere = z > tropoM ? -0.0006 : lerpValue(ml, 0.62 * dryGamma, 0.45 + 0.3 * sink);
      const lidStep = inversionJumpK * (smoothRange(inversionLidM - 50, inversionLidM + 220 * depthScale, z)
        - smoothRange(inversionLidM - 50, inversionLidM + 220 * depthScale, z - aboveM));
      envTemp = envTemp - lapseHere * aboveM + lidStep;
      ti = envTemp;
    }

    const coldSkin = spec.coldPoolDepthM > 1 ? spec.nightChillK * Math.exp(-((z / spec.coldPoolDepthM) ** 1.3)) : 0;
    const tk = Math.max(0.5 * world.meanTemperatureK, ti - coldSkin);
    temperatureK[k] = tk;

    const qs = saturationMixingRatio(world, tk, pRun);
    let rhTarget = lerpValue(spec.surfaceRh, 0.34, smoothRange(1000 * depthScale, 7000 * depthScale, z))
      + 0.16 * spec.itcz - 0.26 * sink * smoothRange(inversionLidM - 100, inversionLidM + 200, z);
    const midBump = smoothRange(moisture.midBaseM - 300 * depthScale, moisture.midBaseM + 50, z)
      * smoothRange(moisture.midBaseM + moisture.midDepthM + 300 * depthScale, moisture.midBaseM + moisture.midDepthM - 50, z);
    rhTarget = lerpValue(rhTarget, moisture.mid, midBump);
    const highBump = smoothRange(moisture.highBaseM - 300 * depthScale, moisture.highBaseM + 50, z)
      * smoothRange(moisture.highBaseM + moisture.highDepthM + 300 * depthScale, moisture.highBaseM + moisture.highDepthM - 50, z);
    const iceRatio = iceSaturationVapourPressurePa(world.vapour, tk) / Math.max(saturationVapourPressurePa(world.vapour, tk), 1e-12);
    rhTarget = lerpValue(rhTarget, moisture.high * (tk < world.vapour.triplePointK - 15 ? iceRatio * 1.1 : 1), highBump);
    const frontBump = smoothRange(moisture.frontalBaseM - 250, moisture.frontalBaseM + 100, z)
      * smoothRange(moisture.frontalTopM + 350, moisture.frontalTopM - 100, z) * moisture.frontalLift;
    rhTarget = lerpValue(rhTarget, tk < world.vapour.triplePointK - 20 ? 1.05 * iceRatio : 1.01, frontBump);

    const fadeOut = smoothRange(mixedDepthM, mixedDepthM + 300 * depthScale, z);
    let q = z <= mixedDepthM
      ? spec.q0 * (1 - 0.05 * z / Math.max(mixedDepthM, 100))
      : lerpValue(Math.min(spec.q0 * 0.94, qs), Math.max(0.03, rhTarget) * qs, fadeOut);
    if (z > tropoM) q = Math.min(q, 0.12 * qs);
    q = Math.min(q, world.mostVapourKgKg ?? Infinity);
    mixingRatio[k] = q;
    relativeHumidity[k] = q / Math.max(qs, 1e-12);

    const zRatio = z / Math.max(tropoM * 0.92, 500);
    const jetProfile = smoothRange(0.08, 1, zRatio) * smoothRange(1.65, 1, zRatio) + 0.08 * Math.min(zRatio, 1);
    const blBoost = 1 + 0.42 * smoothRange(0, 600 * depthScale, z);
    windEastMS[k] = spec.u10 * blBoost + world.sky.spinWay * jetZonal * jetProfile;
    windNorthMS[k] = spec.v10 * blBoost;
    verticalWindMS[k] = 0.14 * moisture.frontalLift * frontBump - 0.015 * sink * smoothRange(500, 2000, z);
  }

  return {
    heightsM,
    temperatureK,
    pressurePa,
    mixingRatio,
    relativeHumidity,
    windEastMS,
    windNorthMS,
    verticalWindMS,
  };
}
