import { pressureAtPa } from '../../../../core/physics/matter/gas-scale';
import { coldTrap } from './stratosphere';
import { stabilityN2 } from './scorer';
import { activeStrokes, type ActiveStroke } from './storms/strokes';
import { rainShareAt } from './rain-share';
import { sinDeclinationAt, sunElevationRad, summerAt } from '../sun';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Moment } from '../../../../universe/time/clock';
import { giantColumnWeatherAt } from '../giant/column';
import {
  advectedSpherePatch,
  clamp01,
  clampValue,
  depthScaleRatio,
  dewPointK,
  eastNorthToTangent,
  lerpValue,
  saturationMixingRatio,
  scaleHeightM,
  smoothRange,
  tangentToEastNorth,
  tropopauseHeightM,
} from '../math';
import {
  properPlace,
  type ClimateMean,
  type ClimateMeanSample,
  type WeatherWorld,
  starFluxWm2,
} from '../records';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { WeatherError } from '../faults';
import type { ColumnProfileInput, ParcelLift, SkyDiagnosis, VerticalColumnArrays } from './cloud-kinds';
import { diagnoseSky } from './clouds';
import { dominantFrontAt, stormVelocityAt } from './fronts';
import { readProfile } from './precip';
import { buildVerticalColumn, liftParcel } from './profile';
import { activeStormsAt, type StormRecord } from './storms';
import { windAt, type WindSample } from './wind';

export interface WeatherOptions {
  readonly detailM?: number;
  readonly lightning?: boolean;
  readonly includeGusts?: boolean;
  readonly storms?: readonly StormRecord[];
  readonly climateSample?: ClimateMeanSample;
  readonly rainShare?: number;
}

export interface WeatherSample {
  readonly strokes?: readonly ActiveStroke[];
  readonly vapour: WeatherWorld['vapour'];
  readonly radiusM: number;
  readonly giant: boolean;
  readonly moment: Moment;
  readonly altitudeM: number;
  readonly pressurePa: number;
  readonly surfacePressurePa: number;
  readonly pressureAnomalyPa: number;
  readonly temperatureK: number;
  readonly surfaceTemperatureK: number;
  readonly inlandShare?: number;
  readonly dryShare?: number;
  readonly groundTemperatureK: number;
  readonly dewPointK: number;
  readonly mixingRatioKgKg: number;
  readonly upperVapourFraction?: number;
  readonly relativeHumidity: number;
  readonly wind: WindSample;
  readonly sky: SkyDiagnosis;
  readonly lift: ParcelLift;
  readonly profile?: VerticalColumnArrays;
  readonly frontalLift: number;
  readonly warmFrontAheadM: number;
  readonly coldFrontBehindM: number;
  readonly nearestStorm: StormRecord | null;
  readonly solarElevationDeg: number;
  readonly reasons: readonly string[];
}

function solarGeometryAt(world: WeatherWorld, dir: Vector3, moment: Moment) {
  const degrees = 180 / Math.PI;
  return {
    elevationDeg: sunElevationRad(world, dir, moment) * degrees,
    prevElevationDeg: sunElevationRad(world, dir, moment, Math.PI / 12) * degrees,
    seasonSummer: summerAt(world, moment) * (dir[2] < 0 ? -1 : 1),
    hemisphereSinDeclination: sinDeclinationAt(world, moment) * (dir[2] < 0 ? -1 : 1),
  };
}

export function weatherAt(world: WeatherWorld, climate: ClimateMean | undefined, dir: Vector3, altitudeM: number,
  moment: Moment, options: WeatherOptions = {}): Result<WeatherSample, WeatherError> {
  const sample = columnAt(world, climate, dir, altitudeM, moment, options);
  if (!options.lightning || !sample.ok || !sample.value.sky.storm.flashRatePerKm2H) return sample;
  const { coreHalfWidthM, anvilReachM } = sample.value.sky.storm;
  const strokes = activeStrokes(world, dir, moment, Math.max(coreHalfWidthM, anvilReachM),
    at => columnAt(world, climate, dir, 0, at, { detailM: options.detailM, includeGusts: false }));
  return strokes.ok ? succeeded({ ...sample.value, strokes: strokes.value }) : strokes;
}

interface WindOfColumn { readonly wind: WindSample; readonly storms: readonly StormRecord[]; readonly climateSample: ClimateMeanSample; readonly stormOut: ReturnType<typeof stormVelocityAt> }
// source: OURS, a reader of the wind alone gets the very wind of the whole column, to the last digit
export function windOfColumn(world: WeatherWorld, climate: ClimateMean | undefined, dir: Vector3, altitudeM: number, moment: Moment, options: WeatherOptions = {}): Result<WindOfColumn, WeatherError> {
  const place = properPlace(world, dir, altitudeM);
  if (!place.ok) return place;
  if (!climate) return failed({ kind: 'climate-not-in-yet' } as const);
  const climateSample = options.climateSample ?? climate.sampleAt(place.value, moment);
  const active = options.storms ? succeeded(options.storms) : activeStormsAt(world, climate, moment);
  if (!active.ok) return active;
  const wind = windAt(world, climate, place.value, altitudeM, moment, { ...options, storms: active.value, climateSample });
  return wind.ok ? succeeded({ wind: wind.value, storms: active.value, climateSample, stormOut: stormVelocityAt(world, active.value, place.value) }) : wind;
}

function columnAt(
  world: WeatherWorld,
  climate: ClimateMean | undefined,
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
    return giantColumnWeatherAt(world.giant, world, d, altitudeM, moment, solar.elevationDeg, options);
  }
  if (!climate) return failed({ kind: 'climate-not-in-yet' });

  const windRes = windOfColumn(world, climate, dir, altitudeM, moment, options);
  if (!windRes.ok) return windRes;
  const { wind, storms, climateSample, stormOut } = windRes.value;

  const sfcWindRes = altitudeM === 10
    ? succeeded(wind)
    : windAt(world, climate, d, 10, moment, { detailM: options.detailM, includeGusts: false, storms, climateSample });
  if (!sfcWindRes.ok) return sfcWindRes;
  const sfcWind = sfcWindRes.value;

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

  // source: OURS, the height told over a sea is that of its bed, and its face stands at the zero level
  const overZeroM = climateSample.seaShare > 0.5 ? elevationAboveSeaM : climateSample.elevationM;
  const surfacePressurePa = Math.max(
    10,
    pressureAtPa(world.surfacePressurePa, overZeroM, Math.max(scaleHeightM(world, surfaceTemperatureK), 100))
      + stormOut.pressureAnomalyPa,
  );

  const rhPatch = 0.08 * advectedSpherePatch(d, moment, world.radiusM, 6.5e5, 48 * 3600, driftTan, world.seed, 'weather.moist');
  const rhFrontBoost = 0.14 * front.frontalLift + 0.08 * front.warmSector - 0.09 * stormOut.anticycloneCalm + 0.12 * stormOut.tropicalWetness;
  const surfaceRh = clampValue(climateSample.relativeHumidity + rhPatch + rhFrontBoost, 0.02, 0.99);
  const q0 = Math.min(saturationMixingRatio(world, surfaceTemperatureK, surfacePressurePa) * surfaceRh, world.mostVapourKgKg ?? Infinity);
  const surfaceDewPointK = dewPointK(world, q0, surfacePressurePa);

  const sink = clamp01(
    stormOut.anticycloneCalm * (0.65 + 0.35 * advectedSpherePatch(d, moment, world.radiusM, 1.3e6, 80 * 3600, driftTan, world.seed, 'weather.sink')),
  );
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

  const [u10, v10] = tangentToEastNorth(d, sfcWind.meanMS);
  const arrays = buildVerticalColumn({
    world,
    altitudeM,
    tropoM,
    depthScale,
    sinLat,
    absLatDeg,
    hemisphereSinDeclination: solar.hemisphereSinDeclination,
    surfacePressurePa,
    surfaceTemperatureK,
    surfaceRh,
    q0,
    mixedDepthM,
    sink,
    inversionLidM,
    inversionJumpK,
    nightChillK,
    coldPoolDepthM,
    itcz,
    moisture: {
      mid: midMoisture,
      midBaseM,
      midDepthM,
      high: highMoisture,
      highBaseM,
      highDepthM,
      frontalLift: front.frontalLift,
      frontalBaseM,
      frontalTopM,
    },
    u10,
    v10,
  });

  const lift = liftParcel(
    world, arrays.heightsM, arrays.temperatureK, arrays.pressurePa, arrays.mixingRatio,
    0.4 + 0.004 * clampValue(sensibleHeatFluxWM2, 0, 350),
  );

  let ridgeWaveAmpM = 0;
  let ridgeWavelengthM = 12000;
  if (climateSample.ridgeHeightM > 150) {
    const zWave = climateSample.ridgeHeightM * 1.3 + 800 * depthScale;
    const n2 = Math.max(1e-6, stabilityN2(world, arrays, zWave, 600));
    const brunt = Math.sqrt(n2);
    const crossWind = Math.max(1, sfcWind.speed10mMS * Math.max(0, climateSample.upwindSlope + 0.4));
    ridgeWavelengthM = clampValue((2 * Math.PI * crossWind) / brunt, 2000, 60000);
    const froude = (brunt * climateSample.ridgeHeightM) / crossWind;
    ridgeWaveAmpM = climateSample.ridgeHeightM * smoothRange(5, 12, crossWind) * smoothRange(3.2, 1.2, froude) * 0.62;
  }

  // source: OURS, a layer is as moist as its part of the column, which holds no more than the air has
  const within = (asked: number, baseM: number, topM: number) =>
    world.mostVapourKgKg === undefined ? asked : Math.min(asked, readProfile(arrays.heightsM, arrays.relativeHumidity, 0.5 * (baseM + topM)));
  const colInput: ColumnProfileInput = {
    ...arrays,
    hemisphereSinDeclination: solar.hemisphereSinDeclination,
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
    frontalLift: within(front.frontalLift, frontalBaseM, frontalTopM),
    frontalBaseM,
    frontalTopM,
    coldFrontProximity: smoothRange(8e4, 0, Math.abs(front.coldFrontBehindM)) * front.stormWeight,
    anticycloneCalm: stormOut.anticycloneCalm,
    midMoisture: within(midMoisture, midBaseM, midBaseM + midDepthM),
    midBaseM,
    midDepthM,
    highMoisture: within(highMoisture, highBaseM, highBaseM + highDepthM),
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

  const rain = options.rainShare === undefined ? rainShareAt(world, climate, sinLat, columnAt) : succeeded(options.rainShare);
  if (!rain.ok) return rain;
  // source: OURS, the cover that the climate of a dry world gives is for its light alone; what stands in the sky comes from the vapour of the column
  const covers = world.mostVapourKgKg === undefined ? climateSample : { ...climateSample, meanHeapsCover: 0, meanDecksCover: 0, meanHighCover: 0 };
  const sky = diagnoseSky(world, colInput, covers, rain.value);
  const altTempK = readProfile(arrays.heightsM, arrays.temperatureK, altitudeM);
  const altPressurePa = readProfile(arrays.heightsM, arrays.pressurePa, altitudeM);
  const altQ = readProfile(arrays.heightsM, arrays.mixingRatio, altitudeM);
  const altRh = readProfile(arrays.heightsM, arrays.relativeHumidity, altitudeM);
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
    vapour: world.vapour, radiusM: world.radiusM, giant: false,
    moment,
    altitudeM,
    pressurePa: altPressurePa,
    surfacePressurePa,
    pressureAnomalyPa: stormOut.pressureAnomalyPa,
    temperatureK: altTempK,
    surfaceTemperatureK,
    inlandShare: climateSample.inlandShare,
    // source: a desert has less than .25 m of rain a year (Koeppen's old bound); the width of the change is OURS
    dryShare: climateSample.inlandShare * smoothRange(0.35, 0.15, climateSample.precipitationMYr),
    groundTemperatureK,
    dewPointK: altDewK,
    mixingRatioKgKg: altQ,
    upperVapourFraction: world.vapour.frost ? coldTrap(world, colInput) : undefined,
    relativeHumidity: altRh,
    wind,
    sky,
    lift,
    profile: arrays,
    frontalLift: front.frontalLift,
    warmFrontAheadM: front.warmFrontAheadM,
    coldFrontBehindM: front.coldFrontBehindM,
    nearestStorm: stormOut.nearestStorm ?? frontStorm,
    solarElevationDeg: solar.elevationDeg,
    reasons,
  });
}
