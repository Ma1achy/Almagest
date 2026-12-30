import { YEAR_S } from '../../../../universe/time/clock';
import { showerCover } from '../../../../core/physics/matter/circulation';
import {
  clamp01,
  clampValue,
  iceSaturationVapourPressurePa,
  lerpValue,
  saturationMixingRatio,
  saturationVapourPressurePa,
  smoothRange,
} from '../math';
import {
  specificGasConstant,
  type ClimateMeanSample,
  type WeatherWorld,
} from '../records';
import type {
  CloudHeaps,
  CloudLayer,
  ColumnProfileInput,
  DustState,
  FogCause,
  FogState,
  PrecipitationKind,
  SkyDiagnosis,
  StormCloud,
  UpperClouds,
} from './cloud-kinds';

// source: mean rain of the Earth, 2.7 mm a day (Adler and others 2017)
const EARTH_RAIN_MMH = 2.7 / 24;
// source: of rain that loses more than this on its way, only streaks are seen (virga)
const ALL_LOST = 0.9;

// source: 1000 mm per metre, 3600 seconds per hour, IAU Julian year from the universe clock.
export const annualMeanMmH = (precipitationMYr: number) => precipitationMYr * 1000 / (YEAR_S / 3600);

export function readProfile(heightsM: Float64Array, values: Float64Array, altitudeM: number): number {
  const n = heightsM.length;
  if (altitudeM <= heightsM[0]!) return values[0]!;
  if (altitudeM >= heightsM[n - 1]!) return values[n - 1]!;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (heightsM[mid]! <= altitudeM) lo = mid;
    else hi = mid;
  }
  const t = (altitudeM - heightsM[lo]!) / Math.max(heightsM[hi]! - heightsM[lo]!, 1e-6);
  return values[lo]! + (values[hi]! - values[lo]!) * t;
}

// source: surface visibility in the whole-weather precipitation model, per kilometre.
export const rainExtinctionPerKm = (rateMmH: number) => 0.12 * rateMmH;

export function finishSkyDiagnosis(
  world: WeatherWorld,
  col: ColumnProfileInput,
  climate: ClimateMeanSample,
  rainShare: number,
  depthScale: number,
  lclM: number,
  sheetBaseM: number,
  deckCover: number,
  frontalRainMmH: number,
  sheets: readonly CloudLayer[],
  heaps: CloudHeaps,
  storm: StormCloud,
): SkyDiagnosis {
  const climateMeanMmH = annualMeanMmH(climate.precipitationMYr);
  let rawRateMmH = 0;
  let precipBaseM = lclM;
  let showeriness = 0.2;
  let initialKind: PrecipitationKind = 'none';

  if (storm.intensity > 0.15) {
    // source: convective storm shower cell areal fraction ~0.04 (whole-weather census.rs)
    rawRateMmH = storm.rainRateMmH * showerCover;
    precipBaseM = storm.baseM;
    showeriness = 1;
    initialKind = storm.hailIndex > 0.5 ? 'hail' : 'rain';
  } else if (frontalRainMmH > 0.04) {
    rawRateMmH = frontalRainMmH;
    precipBaseM = col.frontalBaseM;
    showeriness = 0.15;
    initialKind = 'rain';
  } else if (heaps.cover > 0.08 && heaps.depthM > 2400 * depthScale) {
    rawRateMmH = 0.25 * (heaps.depthM / (1000 * depthScale) - 2.2);
    precipBaseM = heaps.baseM;
    showeriness = 0.85;
    initialKind = 'rain';
  } else if (deckCover > 0.62) {
    rawRateMmH = 0.25 * smoothRange(0.62, 0.94, deckCover);
    precipBaseM = sheetBaseM;
    showeriness = 0.25;
    initialKind = 'drizzle';
  }

  const synopticActivity = clampValue(
    2.6 * col.frontalLift + 3.2 * storm.intensity + 1.8 * col.tropicalWetness + 0.8 * Math.max(0, col.midMoisture - 0.72),
    0,
    6,
  );
  const intermittentFactor = Math.max(0, synopticActivity - 0.14) * 1.35;
  const reachingMmH = rainShare * climateMeanMmH * (0.25 * Math.min(rawRateMmH / EARTH_RAIN_MMH, 8) + 0.75 * intermittentFactor);
  if (reachingMmH > 0.025 && initialKind === 'none') {
    initialKind = reachingMmH < 0.35 ? 'drizzle' : 'rain';
    precipBaseM = Math.min(lclM, col.frontalBaseM, 2500 * depthScale);
  }

  const subCloudRh = readProfile(col.heightsM, col.relativeHumidity, 0.4 * Math.min(precipBaseM, 4000));
  const evapShare = reachingMmH > 0.02
    ? clamp01((1.4 * (1 - subCloudRh) * (precipBaseM / (1000 * depthScale))) / Math.max(reachingMmH, 0.05) ** 0.42)
    : 1;
  const groundRateMmH = evapShare < ALL_LOST ? reachingMmH : 0;
  const cloudBaseRateMmH = reachingMmH / (1 - Math.min(evapShare, ALL_LOST));
  const virga = cloudBaseRateMmH > 0.05 && groundRateMmH < 0.02;

  let precipKind: PrecipitationKind = groundRateMmH > 0.02 ? initialKind : 'none';
  if (precipKind !== 'none' && precipKind !== 'hail') {
    const freezeK = world.vapour.triplePointK;
    let meltDegKm = 0;
    let refreezeDegKm = 0;
    for (let k = 1; k < col.heightsM.length; k++) {
      if (col.heightsM[k]! > precipBaseM) break;
      const dzKm = (col.heightsM[k]! - col.heightsM[k - 1]!) / 1000;
      const dT = col.temperatureK[k]! - freezeK;
      if (dT > 0) meltDegKm += dT * dzKm;
      else refreezeDegKm -= dT * dzKm;
    }
    const startsAsIce = readProfile(col.heightsM, col.temperatureK, precipBaseM + 800 * depthScale) < freezeK - 6;
    const sfcAboveFreeze = col.surfaceTemperatureK - freezeK;
    if (!startsAsIce) {
      precipKind = sfcAboveFreeze < -0.3 ? 'freezing-rain' : initialKind;
    } else if (meltDegKm < 0.35 && sfcAboveFreeze < 1.4) {
      precipKind = 'snow';
    } else if (sfcAboveFreeze > 0) {
      precipKind = meltDegKm < 0.9 ? 'sleet' : initialKind;
    } else {
      precipKind = refreezeDegKm > 0.9 ? 'sleet' : 'freezing-rain';
    }
  }

  const sfcSatRatio = col.mixingRatio[0]! / Math.max(saturationMixingRatio(world, col.surfaceTemperatureK, col.pressurePa[0]!), 1e-12);
  const stillAir = smoothRange(6.5, 2.0, col.surfaceWindMS);
  const nightFog = smoothRange(0.97, 1.04, sfcSatRatio) * stillAir * smoothRange(0.8, 3.0, col.nightChillK);
  const seaFog = col.seaAirDiffK < -1.2
    ? smoothRange(0.95, 1.05, col.mixingRatio[0]! / Math.max(saturationMixingRatio(world, col.surfaceTemperatureK + 0.45 * col.seaAirDiffK, col.pressurePa[0]!), 1e-12))
      * smoothRange(14, 8, col.surfaceWindMS) * smoothRange(1.5, 4, col.surfaceWindMS)
    : 0;
  const steamFog = col.seaAirDiffK > 9 ? smoothRange(9, 18, col.seaAirDiffK) * smoothRange(12, 4, col.surfaceWindMS) : 0;
  const upslopeFog = climate.upwindSlope > 0.08 && lclM < climate.ridgeHeightM + 200
    ? smoothRange(0.08, 0.25, climate.upwindSlope) * smoothRange(0.82, 0.98, col.relativeHumidity[0]!)
    : 0;
  const fogPeak = Math.max(nightFog, seaFog, steamFog, upslopeFog);

  let fog: FogState = { depthM: 0, extinctionPerKm: 0, cause: 'none', intensity: 0, iceShare: 0 };
  if (fogPeak > 0.04) {
    const iceShare = smoothRange(-14, -30, col.surfaceTemperatureK - world.vapour.triplePointK);
    const fogCause: FogCause = iceShare > 0.5
      ? 'ice'
      : steamFog >= fogPeak
        ? 'steam'
        : seaFog >= fogPeak
          ? 'advection-sea'
          : upslopeFog >= fogPeak
            ? 'upslope'
            : 'radiation';
    const depthM = seaFog === fogPeak ? 320 * depthScale : steamFog === fogPeak ? 35 : 25 + 0.75 * col.coldPoolDepthM;
    fog = {
      depthM,
      extinctionPerKm: lerpValue(30, 8, iceShare) * fogPeak,
      cause: fogCause,
      // source: reduced gravity in planet-clouds-4 fog.rs, evaluated for this gas and surface.
      flow: Math.max(nightFog, seaFog) === fogPeak ? {
        reducedGravityMS2: world.gravityMS2 * Math.max(col.nightChillK, -col.seaAirDiffK) / col.surfaceTemperatureK,
        seaDepthM: seaFog === fogPeak ? depthM : 0,
      } : undefined,
      intensity: fogPeak,
      iceShare,
    };
  }

  const earthLike = world.vapour.name === 'water' && world.meanTemperatureK > 275 && world.meanTemperatureK < 310;
  const upper: UpperClouds = earthLike
    ? {
      nacreousStrength: smoothRange(52, 66, col.absLatDeg) * smoothRange(0.55, 0.95, -col.seasonSummer) * smoothRange(300, 900, col.ridgeWaveAmpM),
      noctilucentStrength: smoothRange(0.62, 0.95, col.seasonSummer) * smoothRange(48, 58, col.absLatDeg) * smoothRange(-5.5, -7.5, col.solarElevationDeg) * smoothRange(-17, -14, col.solarElevationDeg),
    }
    : { nacreousStrength: 0, noctilucentStrength: 0 };

  const rhoSfc = col.pressurePa[0]! / (specificGasConstant(world) * Math.max(col.temperatureK[0]!, 30));
  // source: Kok (2010) saltation threshold wind scaling with air density and gravity
  const thresholdWindMS = 9.5 * Math.min(3, Math.max(1e-4, world.surfacePressurePa / 101325) ** -0.5) * Math.max(0.35, Math.sqrt(world.gravityMS2 / 9.81));
  const convectSpeed = Math.max(
    0,
    (world.gravityMS2 / Math.max(col.temperatureK[0]!, 30))
      * (Math.max(0, col.sensibleHeatFluxWM2) / (rhoSfc * world.heatCapacityJKgK))
      * col.mixedDepthM,
  ) ** (1 / 3);
  const dryGround = smoothRange(0.35, 0.08, climate.seaShare + 0.4 * climate.relativeHumidity)
    * Math.max(world.dustSupply, 0.7 * smoothRange(0.25, 0.05, climate.relativeHumidity));
  const localDust = dryGround * smoothRange(0.75 * thresholdWindMS, 1.75 * thresholdWindMS, col.surfaceWindMS + 0.85 * Math.max(0, convectSpeed - 1.5));
  const dustOpticalDepth = clampValue(localDust + 1.4 * col.dustStormBoost * Math.max(world.dustSupply, 0.35), 0, 5);
  const haboobWall = Math.sqrt(dryGround) * smoothRange(10, 20, storm.gustFrontMS);
  const devils = dryGround * smoothRange(160, 310, col.sensibleHeatFluxWM2) * smoothRange(0.55 * thresholdWindMS, 0.2 * thresholdWindMS, col.surfaceWindMS);
  const dust: DustState = {
    opticalDepth: dustOpticalDepth,
    haboobWall,
    devils,
    stormActive: col.dustStormBoost > 0.2 || dustOpticalDepth > 0.35,
  };

  const coolSurface = col.nightChillK > 0.8
    ? smoothRange(0, 3, col.dewPointK - (col.groundTemperatureK - 1.6)) * smoothRange(7, 2, col.surfaceWindMS)
    : 0;
  const dewIntensity = col.groundTemperatureK >= world.vapour.triplePointK ? coolSurface : 0;
  const frostIntensity = col.groundTemperatureK < world.vapour.triplePointK ? coolSurface : 0;

  const contrailAlt = 0.92 * col.tropopauseM;
  const contrailT = readProfile(col.heightsM, col.temperatureK, contrailAlt);
  const contrailIceRh = readProfile(col.heightsM, col.relativeHumidity, contrailAlt)
    * (saturationVapourPressurePa(world.vapour, contrailT) / Math.max(iceSaturationVapourPressurePa(world.vapour, contrailT), 1e-12));
  // source: Schmidt-Appleman contrail formation criterion T < T_freeze - 39 K
  const contrailPersistence = contrailT < world.vapour.triplePointK - 39 ? 0.02 + smoothRange(0.93, 1.12, contrailIceRh) : 0;

  // source: Koschmieder visibility law V = 3.912 / extinction (km)
  const sfcRh = Math.min(col.relativeHumidity[0]!, 0.97);
  const extSurfaceKm = 0.045 * (1 - sfcRh) ** -0.6 + 0.02 + 6 * dustOpticalDepth + fog.extinctionPerKm + rainExtinctionPerKm(groundRateMmH);
  const visibilityM = clampValue((3912 / Math.max(extSurfaceKm, 0.015)), 40, 260000);

  let clearLow = (1 - heaps.cover) * (1 - 0.85 * storm.intensity);
  let clearMid = 1 - 0.7 * storm.intensity;
  let clearHigh = 1 - 0.8 * storm.intensity * storm.anvilShare;
  for (let i = 0; i < sheets.length; i++) {
    const s = sheets[i]!;
    const baseKm = s.baseM / (1000 * depthScale);
    if (s.iceShare > 0.55 || baseKm > 5.5) clearHigh *= 1 - s.cover;
    else if (baseKm > 2.0) clearMid *= 1 - s.cover;
    else clearLow *= 1 - s.cover;
  }
  const cloudCoverLow = clamp01(1 - clearLow);
  const cloudCoverMid = clamp01(1 - clearMid);
  const cloudCoverHigh = clamp01(1 - clearHigh);
  const cloudCoverTotal = clamp01(1 - clearLow * clearMid * clearHigh);

  let dominantCloudKind = 'Clear';
  if (storm.intensity > 0.25) {
    dominantCloudKind = storm.kindName;
  } else {
    let bestScore = 0.04;
    for (const s of sheets) {
      const score = s.cover * (s.cause === 'front' ? 1.25 : 1);
      if (score > bestScore) {
        bestScore = score;
        dominantCloudKind = s.kindName;
      }
    }
    if (heaps.cover > bestScore) dominantCloudKind = heaps.kindName;
  }

  const activePhenomena: string[] = [];
  for (const s of sheets) {
    if (s.cover > 0.12) activePhenomena.push(s.kindName);
    if (s.cavumPits > 0.4) activePhenomena.push('Cavum');
  }
  if (heaps.cover > 0.05 && storm.intensity < 0.3) activePhenomena.push(heaps.kindName);
  if (storm.intensity > 0.25) {
    activePhenomena.push(storm.kindName);
    if (storm.rollCloud > 0.5) activePhenomena.push('Volutus');
  }
  if (fog.intensity > 0.15) activePhenomena.push(`Fog: ${fog.cause}`);
  if (upper.nacreousStrength > 0.4) activePhenomena.push('Nacreous');
  if (upper.noctilucentStrength > 0.4) activePhenomena.push('Noctilucent');
  if (dust.stormActive) activePhenomena.push('Dust storm');
  if (dust.haboobWall > 0.4) activePhenomena.push('Dust wall');
  if (dust.devils > 0.4) activePhenomena.push('Dust devils');
  if (virga) activePhenomena.push('Virga');
  if (precipKind !== 'none') activePhenomena.push(`Precipitation: ${precipKind}`);

  return {
    sheets,
    heaps,
    storm,
    precipitation: {
      kind: precipKind,
      cloudBaseRateMmH,
      groundRateMmH,
      cloudBaseM: precipBaseM,
      showeriness,
      virga,
    },
    fog,
    upper,
    dust,
    visibilityM,
    dewIntensity,
    frostIntensity,
    contrailPersistence,
    cloudCoverLow,
    cloudCoverMid,
    cloudCoverHigh,
    cloudCoverTotal,
    dominantCloudKind,
    activePhenomena,
  };
}
