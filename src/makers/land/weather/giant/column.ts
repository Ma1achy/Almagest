import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Moment } from '../../../../universe/time/clock';
import { succeeded, type Result } from '../../../../core/result';
import type { WeatherError } from '../faults';
import { giantWeatherAt } from './index';
import { clamp01, dewPointK, saturationMixingRatio } from '../math';
import type { GiantRecord, WeatherWorld } from '../records';
import type { WeatherOptions, WeatherSample } from '../sky/column';
import { stormVelocityAt } from '../sky/fronts';
import { activeStormsAt } from '../sky/storms';
import { windAt } from '../sky/wind';

export function giantColumnWeatherAt(
  giantRecord: GiantRecord,
  world: WeatherWorld,
  d: Vector3,
  altitudeM: number,
  moment: Moment,
  solarElevationDeg: number,
  options: WeatherOptions,
): Result<WeatherSample, WeatherError> {
  const giant = giantWeatherAt(giantRecord, world, d, altitudeM, moment, options.detailM);
  const windRes = windAt(world, undefined, d, altitudeM, moment, options);
  if (!windRes.ok) return windRes;
  const stormsRes = options.storms ? succeeded([...options.storms]) : activeStormsAt(world, undefined, moment);
  if (!stormsRes.ok) return stormsRes;
  const stormOut = stormVelocityAt(world, stormsRes.value, d);
  const qs = saturationMixingRatio(world, giant.temperatureK, giant.pressurePa);
  const rh = clamp01(0.45 + 0.5 * giant.bandCloudCover);
  const reasons = [
    `Banded giant jet flow (${Math.round(windRes.value.speedMS)} m/s)`,
    giant.activeStormCover > 0.2
      ? 'Active convective storm plume'
      : `Band cloud cover ${(giant.bandCloudCover * 100).toFixed(0)}%`,
  ];
  if (stormOut.nearestStorm) reasons.push(`Near vortex ${stormOut.nearestStorm.name}`);

  return succeeded({
    vapour: world.vapour, radiusM: world.radiusM, giant: true,
    moment,
    altitudeM,
    pressurePa: giant.pressurePa,
    surfacePressurePa: world.surfacePressurePa + giant.pressureAnomalyPa,
    pressureAnomalyPa: giant.pressureAnomalyPa,
    temperatureK: giant.temperatureK,
    surfaceTemperatureK: world.meanTemperatureK,
    groundTemperatureK: world.meanTemperatureK,
    dewPointK: dewPointK(world, qs * rh, giant.pressurePa),
    mixingRatioKgKg: qs * rh,
    relativeHumidity: rh,
    wind: windRes.value,
    sky: {
      sheets: giant.cloudDecks.map(deck => ({
        condensate: deck.condensate,
        baseM: deck.cloudBaseAltitudeM,
        topM: deck.cloudBaseAltitudeM + deck.thicknessM,
        // source: deckExtinctionPerM in decks.ts, a band has more or less of the cloud, not more or fewer holes
        cover: Math.ceil(deck.cover),
        extinctionPerKm: 1e3 * deck.extinctionPerM * deck.cover,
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
    lift: {
      lclM: 0,
      lfcM: 0,
      equilibriumM: 45000,
      capeJKg: 400 * giant.activeStormCover,
      cinJKg: 0,
      baseTemperatureK: giant.temperatureK,
      freezingLevelM: 0,
      glaciationLevelM: 0,
    },
    frontalLift: 0,
    warmFrontAheadM: 9e6,
    coldFrontBehindM: -9e6,
    nearestStorm: stormOut.nearestStorm,
    solarElevationDeg,
    reasons,
  });
}
