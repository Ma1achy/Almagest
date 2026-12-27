import { rainShareAt } from './rain-share';
import { sunElevationRad, summerAt } from '../sun';
import type { Vector3 } from '../../../core/light/sunlight';
import type { Moment } from '../../../universe/time/clock';
import {
  diagnoseSky,
  readProfile,
  type ColumnProfileInput,
  type ParcelLift,
  type SkyDiagnosis,
} from './clouds';
import { giantWeatherAt } from '../giants';
import {
  advectedSpherePatch,
  clamp01,
  clampValue,
  depthScaleRatio,
  dewPointK,
  dryLapseRateKM,
  eastNorthToTangent,
  iceSaturationVapourPressurePa,
  lerpValue,
  moistLapseRateKM,
  saturationMixingRatio,
  saturationVapourPressurePa,
  scaleHeightM,
  smoothRange,
  tangentToEastNorth,
  tropopauseHeightM,
} from '../math';
import {
  specificGasConstant,
  properPlace,
  type ClimateMean,
  type ClimateMeanSample,
  type WeatherWorld,
  starFluxWm2,
} from '../records';
import { succeeded, type Result } from '../../../core/result';
import type { WeatherError } from '../faults';
import {
  activeStormsAt,
  dominantFrontAt,
  stormVelocityAt,
  type StormRecord,
} from './storms';
import { windAt, type WindSample } from './wind';

export interface WeatherOptions {
  readonly detailM?: number;
  readonly includeGusts?: boolean;
  readonly storms?: readonly StormRecord[];
  readonly climateSample?: ClimateMeanSample;
  readonly rainShare?: number;
}

export interface WeatherSample {
  readonly moment: Moment;
  readonly altitudeM: number;
  readonly pressurePa: number;
  readonly surfacePressurePa: number;
  readonly pressureAnomalyPa: number;
  readonly temperatureK: number;
  readonly surfaceTemperatureK: number;
  readonly dewPointK: number;
  readonly mixingRatioKgKg: number;
  readonly relativeHumidity: number;
  readonly wind: WindSample;
  readonly sky: SkyDiagnosis;
  readonly lift: ParcelLift;
  readonly frontalLift: number;
  readonly warmFrontAheadM: number;
  readonly coldFrontBehindM: number;
  readonly nearestStorm: StormRecord | null;
  readonly solarElevationDeg: number;
  readonly reasons: readonly string[];
}

const COLUMN_LEVELS = 32;

function solarGeometryAt(world: WeatherWorld, dir: Vector3, moment: Moment) {
  const degrees = 180 / Math.PI;
  return {
    elevationDeg: sunElevationRad(world, dir, moment) * degrees,
    prevElevationDeg: sunElevationRad(world, dir, moment, Math.PI / 12) * degrees,
    seasonSummer: summerAt(world, moment) * (dir[2] < 0 ? -1 : 1),
  };
}

function liftParcel(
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

export function weatherAt(
  world: WeatherWorld,
  climate: ClimateMean,
  dir: Vector3,
  altitudeM: number,
  moment: Moment,
  options: WeatherOptions = {},
): Result<WeatherSample, WeatherError> {
  const place = properPlace(world, dir, altitudeM);
  if (!place.ok) return place;
  const d = place.value;
  const solar = solarGeometryAt(world, d, moment);

  if (world.giant) {
    const giant = giantWeatherAt(world.giant, world, d, altitudeM, moment);
    const windRes = windAt(world, climate, d, altitudeM, moment, options);
    if (!windRes.ok) return windRes;
    const stormsRes = options.storms ? succeeded([...options.storms]) : activeStormsAt(world, climate, moment);
    if (!stormsRes.ok) return stormsRes;
    const stormOut = stormVelocityAt(world, stormsRes.value, d);
    const qs = saturationMixingRatio(world, giant.temperatureK, giant.pressurePa);
    const rh = clamp01(0.45 + 0.5 * giant.bandCloudCover);
    const reasons = [
      `Banded giant jet flow (${Math.round(windRes.value.speedMS)} m/s)`,
      giant.activeStormCover > 0.2 ? 'Active convective storm plume' : `Band cloud cover ${(giant.bandCloudCover * 100).toFixed(0)}%`,
    ];
    if (stormOut.nearestStorm) reasons.push(`Near vortex ${stormOut.nearestStorm.name}`);

    return succeeded({
      moment,
      altitudeM,
      pressurePa: giant.pressurePa,
      surfacePressurePa: world.surfacePressurePa + giant.pressureAnomalyPa,
      pressureAnomalyPa: giant.pressureAnomalyPa,
      temperatureK: giant.temperatureK,
      surfaceTemperatureK: world.meanTemperatureK,
      dewPointK: dewPointK(world, qs * rh, giant.pressurePa),
      mixingRatioKgKg: qs * rh,
      relativeHumidity: rh,
      wind: windRes.value,
      sky: {
        sheets: giant.cloudDecks.map(deck => ({
          baseM: deck.cloudBaseAltitudeM,
          topM: deck.cloudBaseAltitudeM + 8000,
          cover: deck.cover,
          extinctionPerKm: 12,
          iceShare: deck.condensate.name === 'ammonia' || deck.condensate.name === 'methane' ? 0.85 : 0.2,
          cellWidthM: 40000,
          lumpiness: 0.4,
          rolls: 0.7,
          turrets: giant.activeStormCover,
          fray: 0.35,
          virgaDepthM: 0,
          holes: 0,
          billowHeightM: 0,
          cavumPits: 0,
          driftEastMS: windRes.value.eastMS,
          driftNorthMS: windRes.value.northMS,
          cause: 'subsidence-deck',
          kindName: giant.dominantCloudKind,
        })),
        heaps: { baseM: 0, depthM: 0, cover: 0, halfWidthM: 0, vigour: 0, streetAlignment: 0, torn: 0, kindName: 'Clear' },
        storm: {
          intensity: giant.activeStormCover,
          baseM: 0,
          topM: 45000,
          coreHalfWidthM: 25000,
          updraughtMS: giant.verticalWindMS,
          shear6kmMS: windRes.value.shearPerS * 6000,
          rotation: 0.4,
          gustFrontMS: 0,
          shelfCloud: 0,
          rollCloud: 0,
          mammatus: 0,
          wallCloud: 0,
          funnelCloud: 0,
          pileusCap: 0,
          anvilShare: giant.activeStormCover,
          anvilReachM: 80000,
          rainRateMmH: 0,
          hailIndex: 0,
          flashRatePerKm2H: giant.lightningRatePerKm2H,
          kindName: giant.activeStormCover > 0.3 ? 'Cumulonimbus capillatus incus' : 'Clear',
        },
        precipitation: { kind: 'none', cloudBaseRateMmH: 0, groundRateMmH: 0, cloudBaseM: 0, showeriness: 0, virga: false },
        fog: { depthM: 0, extinctionPerKm: 0, cause: 'none', intensity: 0, iceShare: 0 },
        upper: { nacreousStrength: 0, noctilucentStrength: 0 },
        dust: { opticalDepth: 0, haboobWall: 0, devils: 0, stormActive: false },
        visibilityM: 45000,
        dewIntensity: 0,
        frostIntensity: 0,
        contrailPersistence: 0,
        cloudCoverLow: giant.bandCloudCover,
        cloudCoverMid: giant.bandCloudCover * 0.7,
        cloudCoverHigh: giant.activeStormCover * 0.8 + 0.15,
        cloudCoverTotal: giant.bandCloudCover,
        dominantCloudKind: giant.dominantCloudKind,
        activePhenomena: giant.activeStormCover > 0.25 ? [giant.dominantCloudKind, 'Deep lightning'] : [giant.dominantCloudKind],
      },
      lift: { lclM: 0, lfcM: 0, equilibriumM: 45000, capeJKg: 400 * giant.activeStormCover, cinJKg: 0, baseTemperatureK: giant.temperatureK, freezingLevelM: 0, glaciationLevelM: 0 },
      frontalLift: 0,
      warmFrontAheadM: 9e6,
      coldFrontBehindM: -9e6,
      nearestStorm: stormOut.nearestStorm,
      solarElevationDeg: solar.elevationDeg,
      reasons,
    });
  }

  const climateSample = options.climateSample ?? climate.sampleAt(d, moment);
  const active = options.storms ? succeeded(options.storms) : activeStormsAt(world, climate, moment);
  if (!active.ok) return active;
  const storms = active.value;

  const windRes = windAt(world, climate, d, altitudeM, moment, {
    ...options,
    storms,
    climateSample,
  });
  if (!windRes.ok) return windRes;
  const wind = windRes.value;

  const sfcWindRes = altitudeM === 10
    ? windRes
    : windAt(world, climate, d, 10, moment, { detailM: options.detailM, includeGusts: false, storms, climateSample });
  if (!sfcWindRes.ok) return sfcWindRes;
  const sfcWind = sfcWindRes.value;

  const stormOut = stormVelocityAt(world, storms, d);
  const { front, storm: frontStorm } = dominantFrontAt(world, storms, d);
  const depthScale = clampValue(depthScaleRatio(world), 0.4, 6);
  const sinLat = clampValue(d[2], -1, 1);
  const absLatDeg = Math.asin(Math.abs(sinLat)) * (180 / Math.PI);
  const tropoM = tropopauseHeightM(world, sinLat);

  const elevationAboveSeaM = Math.max(climateSample.elevationM, 0);
  const climateSurfaceTempK = climateSample.seaLevelTemperatureK - world.lapseKM * elevationAboveSeaM;

  const clearSky = 1 - 0.72 * front.frontalLift;
  const diurnalDeltaK = climateSample.dayWaveK * clearSky;

  const driftTan = eastNorthToTangent(d, climateSample.meanWindEastMS, climateSample.meanWindNorthMS);
  const synopticTempPatch = 1.4 * advectedSpherePatch(d, moment, world.radiusM, 1.1e6, 72 * 3600, driftTan, world.seed, 'weather.temp');
  const airMassDeltaK = front.stormWeight * (4.2 * front.warmSector - 3.6 * front.coldFrontLift - 2.2 * front.warmFrontLift)
    + (stormOut.pressureAnomalyPa / Math.max(world.surfacePressurePa, 1000)) * 90;

  const surfaceTemperatureK = Math.max(30, climateSurfaceTempK + diurnalDeltaK + synopticTempPatch + airMassDeltaK);
  const sstK = Math.max(world.vapour.triplePointK - 1.8, climateSample.seaLevelTemperatureK);
  const seaAirDiffK = climateSample.seaShare > 0.5 ? sstK - surfaceTemperatureK : 0;

  const sinElPos = Math.max(0, Math.sin(solar.elevationDeg * (Math.PI / 180)));
  const prevElPos = Math.max(0, Math.sin(solar.prevElevationDeg * (Math.PI / 180)));
  const heatShare = lerpValue(0.48, 0.04, climateSample.seaShare) * (1 - 0.55 * climateSample.relativeHumidity);
  const sensibleHeatFluxWM2 = starFluxWm2(world) * 0.7 * clearSky * heatShare * sinElPos
    + (climateSample.seaShare > 0.5 ? Math.max(0, 6 * seaAirDiffK * (3 + sfcWind.speed10mMS)) : 0);
  const previousHeatFluxWM2 = starFluxWm2(world) * 0.7 * clearSky * heatShare * prevElPos;
  const nightChillK = climateSample.seaShare < 0.5 && solar.elevationDeg < 0
    ? Math.max(0, -diurnalDeltaK) * smoothRange(6, 1.5, sfcWind.speed10mMS) * clearSky
    : 0;
  const coldPoolDepthM = nightChillK > 0.1 ? (70 + 18 * nightChillK) * depthScale : 0;
  const groundTemperatureK = climateSample.seaShare > 0.5
    ? sstK
    : surfaceTemperatureK + 0.025 * sensibleHeatFluxWM2 - 0.35 * nightChillK;

  const surfacePressurePa = Math.max(
    10,
    world.surfacePressurePa * Math.exp(-elevationAboveSeaM / Math.max(scaleHeightM(world, surfaceTemperatureK), 100))
      + stormOut.pressureAnomalyPa,
  );

  const rhPatch = 0.08 * advectedSpherePatch(d, moment, world.radiusM, 6.5e5, 48 * 3600, driftTan, world.seed, 'weather.moist');
  const rhFrontBoost = 0.14 * front.frontalLift + 0.08 * front.warmSector - 0.09 * stormOut.anticycloneCalm + 0.12 * stormOut.tropicalWetness;
  const surfaceRh = clampValue(climateSample.relativeHumidity + rhPatch + rhFrontBoost, 0.02, 0.99);
  const q0 = saturationMixingRatio(world, surfaceTemperatureK, surfacePressurePa) * surfaceRh;
  const surfaceDewPointK = dewPointK(world, q0, surfacePressurePa);

  const sink = clamp01(stormOut.anticycloneCalm * (0.65 + 0.35 * advectedSpherePatch(d, moment, world.radiusM, 1.3e6, 80 * 3600, driftTan, world.seed, 'weather.sink')));
  const inversionLidM = Math.max(350 * depthScale, lerpValue(2600, 1050, sink) * depthScale);
  const inversionJumpK = Math.max(0, 8.5 * sink + 2.5 * front.coldFrontLift);
  const mixedDepthM = wind.mixedDepthM;

  const frontWeight = front.warmFrontLift + front.coldFrontLift + 1e-6;
  const warmShare = front.warmFrontLift / frontWeight;
  const warmBaseM = (550 + Math.max(front.warmFrontAheadM, 0) / 118) * depthScale;
  const warmTopM = warmBaseM + lerpValue(7400, 900, smoothRange(1.2e5, 1.0e6, front.warmFrontAheadM)) * depthScale;
  const coldBaseM = (500 + Math.max(front.coldFrontBehindM, 0) / 70) * depthScale;
  const coldTopM = lerpValue(8800, 4800, smoothRange(0, 3e5, front.coldFrontBehindM)) * depthScale;
  const frontalBaseM = warmBaseM * warmShare + coldBaseM * (1 - warmShare);
  const frontalTopM = Math.min(tropoM, warmTopM * warmShare + coldTopM * (1 - warmShare));

  const midPatch = advectedSpherePatch(d, moment, world.radiusM, 5.5e5, 36 * 3600, driftTan, world.seed, 'weather.mid');
  const highPatch = advectedSpherePatch(d, moment, world.radiusM, 7.5e5, 42 * 3600, driftTan, world.seed, 'weather.high');
  const itcz = Math.exp(-((absLatDeg / 11) ** 2));
  const midMoisture = clamp01(0.45 + 0.38 * climateSample.relativeHumidity + 0.32 * midPatch + 0.14 * itcz - 0.28 * sink + 0.18 * front.frontalLift);
  const highMoisture = clamp01(0.42 + 0.36 * climateSample.meanHighCover + 0.34 * highPatch + 0.12 * itcz - 0.18 * sink + 0.22 * front.frontalLift);
  const midBaseM = (3200 + 900 * midPatch * 0.5) * depthScale;
  const midDepthM = Math.max(250, (650 + 350 * midPatch * 0.5)) * depthScale;
  const highBaseM = (0.72 + 0.05 * highPatch) * tropoM;
  const highDepthM = Math.max(350, (1100 + 600 * highPatch * 0.5)) * depthScale;

  const heightsM = new Float64Array(COLUMN_LEVELS);
  const temperatureK = new Float64Array(COLUMN_LEVELS);
  const pressurePa = new Float64Array(COLUMN_LEVELS);
  const mixingRatio = new Float64Array(COLUMN_LEVELS);
  const relativeHumidity = new Float64Array(COLUMN_LEVELS);
  const windEastMS = new Float64Array(COLUMN_LEVELS);
  const windNorthMS = new Float64Array(COLUMN_LEVELS);
  const verticalWindMS = new Float64Array(COLUMN_LEVELS);

  const colTopM = Math.max(1.25 * tropoM, altitudeM + 1000);
  const rDry = specificGasConstant(world);
  const dryGamma = dryLapseRateKM(world);
  const [u10, v10] = tangentToEastNorth(d, sfcWind.meanMS);
  const belt = smoothRange(22, 34, absLatDeg) * smoothRange(78, 62, absLatDeg);
  const peakJetMS = 38 * clampValue((starFluxWm2(world) / 1361) ** 0.25, 0.3, 2.5);
  const jetZonal = lerpValue(-6, peakJetMS, belt) * (1 - 0.22 * solar.seasonSummer) * Math.sqrt(Math.max(0, 1 - sinLat * sinLat));

  let pRun = surfacePressurePa;
  let envTemp = surfaceTemperatureK - dryGamma * mixedDepthM;
  let prevZ = 0;

  for (let k = 0; k < COLUMN_LEVELS; k++) {
    const frac = k / (COLUMN_LEVELS - 1);
    const z = colTopM * frac * Math.sqrt(frac);
    const dz = z - prevZ;
    prevZ = z;
    heightsM[k] = z;

    const prevT = k === 0 ? surfaceTemperatureK : temperatureK[k - 1]!;
    pRun *= Math.exp((-dz * world.gravityMS2) / (rDry * Math.max(prevT, 25)));
    pressurePa[k] = pRun;

    let ti: number;
    if (z <= mixedDepthM) {
      ti = surfaceTemperatureK - dryGamma * z;
    } else {
      const ml = moistLapseRateKM(world, envTemp, pRun);
      const lapseHere = z > tropoM ? -0.0006 : lerpValue(ml, 0.62 * dryGamma, 0.45 + 0.3 * sink);
      const lidStep = inversionJumpK * (smoothRange(inversionLidM - 50, inversionLidM + 220 * depthScale, z)
        - smoothRange(inversionLidM - 50, inversionLidM + 220 * depthScale, z - dz));
      envTemp = envTemp - lapseHere * dz + lidStep;
      ti = envTemp;
    }

    const coldSkin = coldPoolDepthM > 1 ? nightChillK * Math.exp(-((z / coldPoolDepthM) ** 1.3)) : 0;
    const tk = Math.max(0.5 * world.meanTemperatureK, ti - coldSkin);
    temperatureK[k] = tk;

    const qs = saturationMixingRatio(world, tk, pRun);
    let rhTarget = lerpValue(surfaceRh, 0.34, smoothRange(1000 * depthScale, 7000 * depthScale, z))
      + 0.16 * itcz - 0.26 * sink * smoothRange(inversionLidM - 100, inversionLidM + 200, z);
    const midBump = smoothRange(midBaseM - 300 * depthScale, midBaseM + 50, z)
      * smoothRange(midBaseM + midDepthM + 300 * depthScale, midBaseM + midDepthM - 50, z);
    rhTarget = lerpValue(rhTarget, midMoisture, midBump);
    const highBump = smoothRange(highBaseM - 300 * depthScale, highBaseM + 50, z)
      * smoothRange(highBaseM + highDepthM + 300 * depthScale, highBaseM + highDepthM - 50, z);
    const iceRatio = iceSaturationVapourPressurePa(world.vapour, tk) / Math.max(saturationVapourPressurePa(world.vapour, tk), 1e-12);
    rhTarget = lerpValue(rhTarget, highMoisture * (tk < world.vapour.triplePointK - 15 ? iceRatio * 1.1 : 1), highBump);
    const frontBump = smoothRange(frontalBaseM - 250, frontalBaseM + 100, z)
      * smoothRange(frontalTopM + 350, frontalTopM - 100, z) * front.frontalLift;
    rhTarget = lerpValue(rhTarget, tk < world.vapour.triplePointK - 20 ? 1.05 * iceRatio : 1.01, frontBump);

    const fadeOut = smoothRange(mixedDepthM, mixedDepthM + 300 * depthScale, z);
    let q = z <= mixedDepthM
      ? q0 * (1 - 0.05 * z / Math.max(mixedDepthM, 100))
      : lerpValue(Math.min(q0 * 0.94, qs), Math.max(0.03, rhTarget) * qs, fadeOut);
    if (z > tropoM) q = Math.min(q, 0.12 * qs);
    mixingRatio[k] = q;
    relativeHumidity[k] = q / Math.max(qs, 1e-12);

    const zRatio = z / Math.max(tropoM * 0.92, 500);
    const jetProfile = smoothRange(0.08, 1, zRatio) * smoothRange(1.65, 1, zRatio) + 0.08 * Math.min(zRatio, 1);
    const blBoost = 1 + 0.42 * smoothRange(0, 600 * depthScale, z);
    windEastMS[k] = u10 * blBoost + world.sky.spinWay * jetZonal * jetProfile;
    windNorthMS[k] = v10 * blBoost;
    verticalWindMS[k] = 0.14 * front.frontalLift * frontBump - 0.015 * sink * smoothRange(500, 2000, z);
  }

  const lift = liftParcel(world, heightsM, temperatureK, pressurePa, mixingRatio, 0.4 + 0.004 * clampValue(sensibleHeatFluxWM2, 0, 350));

  let ridgeWaveAmpM = 0;
  let ridgeWavelengthM = 12000;
  if (climateSample.ridgeHeightM > 150) {
    const zWave = climateSample.ridgeHeightM * 1.3 + 800 * depthScale;
    const tLow = readProfile(heightsM, temperatureK, Math.max(0, zWave - 600));
    const tHi = readProfile(heightsM, temperatureK, zWave + 600);
    const tMid = readProfile(heightsM, temperatureK, zWave);
    const n2 = Math.max(1e-6, (world.gravityMS2 / Math.max(tMid, 30)) * ((tHi - tLow) / 1200 + dryGamma));
    const brunt = Math.sqrt(n2);
    const crossWind = Math.max(1, sfcWind.speed10mMS * Math.max(0, climateSample.upwindSlope + 0.4));
    ridgeWavelengthM = clampValue((2 * Math.PI * crossWind) / brunt, 2000, 60000);
    const froude = (brunt * climateSample.ridgeHeightM) / crossWind;
    ridgeWaveAmpM = climateSample.ridgeHeightM * smoothRange(5, 12, crossWind) * smoothRange(3.2, 1.2, froude) * 0.62;
  }

  const colInput: ColumnProfileInput = {
    heightsM,
    temperatureK,
    pressurePa,
    mixingRatio,
    relativeHumidity,
    windEastMS,
    windNorthMS,
    verticalWindMS,
    lift,
    surfaceTemperatureK,
    groundTemperatureK,
    dewPointK: surfaceDewPointK,
    sensibleHeatFluxWM2,
    previousHeatFluxWM2,
    mixedDepthM,
    inversionLidM,
    inversionJumpK,
    tropopauseM: tropoM,
    surfaceWindMS: sfcWind.speed10mMS,
    nightChillK,
    coldPoolDepthM,
    seaAirDiffK,
    frontalLift: front.frontalLift,
    frontalBaseM,
    frontalTopM,
    coldFrontProximity: smoothRange(8e4, 0, Math.abs(front.coldFrontBehindM)) * front.stormWeight,
    anticycloneCalm: stormOut.anticycloneCalm,
    midMoisture,
    midBaseM,
    midDepthM,
    highMoisture,
    highBaseM,
    highDepthM,
    ridgeWaveAmpM,
    ridgeWavelengthM,
    dustStormBoost: stormOut.dustStormBoost,
    tropicalWetness: stormOut.tropicalWetness,
    solarElevationDeg: solar.elevationDeg,
    seasonSummer: solar.seasonSummer,
    absLatDeg,
  };

  const sky = diagnoseSky(world, colInput, climateSample, options.rainShare ?? rainShareAt(world, climate, sinLat, weatherAt));
  const altTempK = readProfile(heightsM, temperatureK, altitudeM);
  const altPressurePa = readProfile(heightsM, pressurePa, altitudeM);
  const altQ = readProfile(heightsM, mixingRatio, altitudeM);
  const altRh = readProfile(heightsM, relativeHumidity, altitudeM);
  const altDewK = dewPointK(world, altQ, altPressurePa);

  const reasons: string[] = [];
  if (frontStorm && front.frontalLift > 0.15) {
    reasons.push(`Frontal lift from low ${frontStorm.name} (${front.coldFrontLift > front.warmFrontLift ? 'cold front' : 'warm front'})`);
  } else if (stormOut.nearestStorm) {
    reasons.push(`Influenced by ${stormOut.nearestStorm.kind} ${stormOut.nearestStorm.name}`);
  } else {
    reasons.push('Background climate circulation');
  }
  if (climateSample.upwindSlope > 0.1) reasons.push('Windward orographic ascent');
  else if (climateSample.upwindSlope < -0.1) reasons.push('Downslope lee drying');
  if (sky.storm.intensity > 0.2) reasons.push(`Deep convection (CAPE ${Math.round(lift.capeJKg)} J/kg)`);
  if (sky.dust.stormActive) reasons.push(`Airborne dust (optical depth ${sky.dust.opticalDepth.toFixed(2)})`);
  if (sky.precipitation.kind !== 'none') reasons.push(`${sky.precipitation.kind} at ${sky.precipitation.groundRateMmH.toFixed(1)} mm/h`);

  return succeeded({
    moment,
    altitudeM,
    pressurePa: altPressurePa,
    surfacePressurePa,
    pressureAnomalyPa: stormOut.pressureAnomalyPa,
    temperatureK: altTempK,
    surfaceTemperatureK,
    dewPointK: altDewK,
    mixingRatioKgKg: altQ,
    relativeHumidity: altRh,
    wind,
    sky,
    lift,
    frontalLift: front.frontalLift,
    warmFrontAheadM: front.warmFrontAheadM,
    coldFrontBehindM: front.coldFrontBehindM,
    nearestStorm: stormOut.nearestStorm ?? frontStorm,
    solarElevationDeg: solar.elevationDeg,
    reasons,
  });
}
