import { hourAngleAt, seasonalJetFactor, sinDeclinationAt } from '../sun';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { Moment } from '../../../../universe/time/clock';
import { giantWeatherAt } from '../giant/index';
import {
  advectedStreamCurl,
  clamp01,
  clampValue,
  cross3,
  eastNorthToTangent,
  lerpValue,
  smoothRange,
  tangentProject,
  tangentToEastNorth,
  tropopauseHeightM,
} from '../math';
import {
  hadleyEdgeRad,
  specificGasConstant,
  properPlace,
  type ClimateMean,
  type ClimateMeanSample,
  type WeatherWorld,
  starFluxWm2,
} from '../records';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { WeatherError } from '../faults';
import { dominantFrontAt, stormVelocityAt } from './fronts';
import { boundaryLayerSpeedFactor, surfaceDrag, turbulentGustAt } from './gusts';
import { activeStormsAt, rossbyRadiusM, stormShare, type StormRecord } from './storms';

// source: sea breeze is strongest some three hours after noon (Simpson 1994)
const BREEZE_AFTER_NOON_RAD = 0.8;

export interface WindOptions {
  readonly detailM?: number;
  readonly includeGusts?: boolean;
  readonly includeVerticalGust?: boolean;
  readonly storms?: readonly StormRecord[];
  readonly climateSample?: ClimateMeanSample;
  readonly gustFrontMS?: number;
}

export interface WindSample {
  readonly velocityMS: Vector3;
  readonly meanMS: Vector3;
  readonly gustMS: Vector3;
  readonly eastMS: number;
  readonly northMS: number;
  readonly upMS: number;
  readonly speedMS: number;
  readonly speed10mMS: number;
  readonly frictionSpeedMS: number;
  readonly roughnessM: number;
  readonly invObukhovM: number;
  readonly mixedDepthM: number;
  readonly unresolvedGustRmsMS: number;
  readonly shearPerS: number;
  readonly seaShare: number;
  readonly pressureAnomalyPa: number;
  readonly anticycloneCalm: number;
}

function synopticWaveWind(world: WeatherWorld, dir: Vector3, moment: Moment, share: number): Vector3 {
  const rd = Math.min(rossbyRadiusM(world), 0.32 * world.radiusM);
  const beltRad = hadleyEdgeRad(world);
  const latScale = Math.abs(Math.asin(clampValue(dir[2], -1, 1))) / beltRad;
  const amp = 0.35 + 0.65 * smoothRange(0.55, 1.45, latScale) * smoothRange(2.9, 2.1, latScale);
  const jetScale = clampValue((starFluxWm2(world) / 1361) ** 0.25, 0.35, 2.2);

  let vx = 0;
  let vy = 0;
  let vz = 0;
  const scales = [4.6, 2.2, 1.1] as const;
  const speeds = [2.0, 2.2, 1.4] as const;
  const lives = [5.5 * 86400, 3.8 * 86400, 2.2 * 86400] as const;

  for (let q = 0; q < 3; q++) {
    const wavelengthM = rd * scales[q]!;
    const driftAngular = (world.sky.spinWay * 6.5 * jetScale) / world.radiusM;
    const sample = advectedStreamCurl(
      dir,
      moment,
      world.radiusM,
      wavelengthM,
      lives[q]!,
      driftAngular,
      world.seed,
      `weather.wave.${q}`,
    );
    const factor = amp * speeds[q]! * share;
    vx += sample.curl[0] * factor;
    vy += sample.curl[1] * factor;
    vz += sample.curl[2] * factor;
  }
  return [vx, vy, vz];
}

function jetStreamAloftMS(world: WeatherWorld, dir: Vector3, altitudeM: number, moment: Moment): Vector3 {
  const sinLat = clampValue(dir[2], -1, 1);
  const absLatDeg = Math.asin(Math.abs(sinLat)) * (180 / Math.PI);
  const belt = smoothRange(22, 34, absLatDeg) * smoothRange(78, 62, absLatDeg);
  const tropoM = tropopauseHeightM(world, sinLat);
  const zRatio = altitudeM / Math.max(tropoM * 0.92, 500);
  const jetVertical = smoothRange(0.08, 1.0, zRatio) * smoothRange(1.65, 1.0, zRatio) + 0.08 * Math.min(zRatio, 1);
  if (jetVertical <= 1e-4) return [0, 0, 0];

  const hemisphereSinDeclination = sinDeclinationAt(world, moment) * (sinLat < 0 ? -1 : 1);
  const peakJetMS = 38 * clampValue(
    (starFluxWm2(world) / 1361) ** 0.25 * (101325 / Math.max(world.surfacePressurePa, 500)) ** 0.12,
    0.3,
    2.5,
  );
  const zonalMS = lerpValue(-6, peakJetMS, belt) * seasonalJetFactor(hemisphereSinDeclination) * jetVertical * Math.sqrt(Math.max(0, 1 - sinLat * sinLat));
  return eastNorthToTangent(dir, world.sky.spinWay * zonalMS, 0);
}

export function windAt(
  world: WeatherWorld,
  climate: ClimateMean | undefined,
  dir: Vector3,
  altitudeM: number,
  moment: Moment,
  options: WindOptions = {},
): Result<WindSample, WeatherError> {
  const place = properPlace(world, dir, altitudeM);
  if (!place.ok) return place;
  const d = place.value;
  const detailM = options.detailM ?? 20;
  const includeGusts = options.includeGusts ?? true;

  if (world.giant) {
    const giant = giantWeatherAt(world.giant, world, d, altitudeM, moment);
    const [eastMS, northMS] = tangentToEastNorth(d, giant.windTangentMS);
    const speedMS = Math.hypot(eastMS, northMS);
    const roughnessM = 0.001;
    const frictionSpeedMS = 0.032 * speedMS;
    const mixedDepthM = 4000;
    const gustOut = includeGusts
      ? turbulentGustAt(world, d, altitudeM, moment, giant.windTangentMS, frictionSpeedMS, 0, mixedDepthM, detailM, options.includeVerticalGust ?? false)
      : { gustMS: [0, 0, 0] as Vector3, unresolvedRmsMS: frictionSpeedMS * 1.4 };
    const total: Vector3 = [
      giant.windTangentMS[0] + gustOut.gustMS[0] + d[0] * giant.verticalWindMS,
      giant.windTangentMS[1] + gustOut.gustMS[1] + d[1] * giant.verticalWindMS,
      giant.windTangentMS[2] + gustOut.gustMS[2] + d[2] * giant.verticalWindMS,
    ];
    const [totEast, totNorth] = tangentToEastNorth(d, total);
    return succeeded({
      velocityMS: total,
      meanMS: giant.windTangentMS,
      gustMS: gustOut.gustMS,
      eastMS: totEast,
      northMS: totNorth,
      upMS: giant.verticalWindMS,
      speedMS: Math.hypot(totEast, totNorth, giant.verticalWindMS),
      speed10mMS: speedMS,
      frictionSpeedMS,
      roughnessM,
      invObukhovM: 0,
      mixedDepthM,
      unresolvedGustRmsMS: gustOut.unresolvedRmsMS,
      shearPerS: speedMS / Math.max(4 * mixedDepthM, 1000),
      seaShare: 0,
      pressureAnomalyPa: giant.pressureAnomalyPa,
      anticycloneCalm: 0,
    });
  }

  if (!climate) return failed({ kind: 'climate-not-in-yet' });
  const climateSample = options.climateSample ?? climate.sampleAt(d, moment);
  const active = options.storms ? succeeded(options.storms) : activeStormsAt(world, climate, moment);
  if (!active.ok) return active;
  const storms = active.value;

  const baseMeanTan = eastNorthToTangent(d, climateSample.meanWindEastMS, climateSample.meanWindNorthMS);
  const waveTan = synopticWaveWind(world, d, moment, stormShare(world, climate));
  const stormOut = stormVelocityAt(world, storms, d);
  const { front } = dominantFrontAt(world, storms, d);

  const frontShiftTan = front.coldFrontLift > 0.01
    ? eastNorthToTangent(d, 2.5 * world.sky.spinWay * front.coldFrontLift, -4.5 * Math.sign(d[2] || 1) * front.coldFrontLift)
    : ([0, 0, 0] as Vector3);

  const coastalBand = 4 * climateSample.inlandShare * (1 - climateSample.inlandShare);
  let breezeTan: Vector3 = [0, 0, 0];
  if (coastalBand > 0.05 && !world.sky.locked) {
    const breezeWave = Math.cos(hourAngleAt(world, d, moment) - BREEZE_AFTER_NOON_RAD);
    const cosLat = Math.sqrt(Math.max(0, 1 - d[2] * d[2]));
    const breezeMS = 3.2 * coastalBand * cosLat * breezeWave * (1 - stormOut.anticycloneCalm * 0.4);
    breezeTan = eastNorthToTangent(d, breezeMS * 0.6, breezeMS * 0.8);
  }

  let wind10Tan = tangentProject([
    baseMeanTan[0] + waveTan[0] + stormOut.velocityTangentMS[0] + frontShiftTan[0] + breezeTan[0],
    baseMeanTan[1] + waveTan[1] + stormOut.velocityTangentMS[1] + frontShiftTan[1] + breezeTan[1],
    baseMeanTan[2] + waveTan[2] + stormOut.velocityTangentMS[2] + frontShiftTan[2] + breezeTan[2],
  ], d);

  const terrainSpeedup = 1 + clampValue(climateSample.upwindSlope * 0.35, -0.25, 0.4);
  const surfaceFactor = lerpValue(0.86, 1.0, climateSample.seaShare) * terrainSpeedup;
  wind10Tan = [wind10Tan[0] * surfaceFactor, wind10Tan[1] * surfaceFactor, wind10Tan[2] * surfaceFactor];

  if (options.gustFrontMS && options.gustFrontMS > 0) {
    const u10Len = Math.hypot(wind10Tan[0], wind10Tan[1], wind10Tan[2]);
    const scale = u10Len > 0.1 ? (u10Len + options.gustFrontMS) / u10Len : 1;
    wind10Tan = [wind10Tan[0] * scale, wind10Tan[1] * scale, wind10Tan[2] * scale];
  }

  const speed10mMS = Math.hypot(wind10Tan[0], wind10Tan[1], wind10Tan[2]);
  const airDensity = world.surfacePressurePa / (specificGasConstant(world) * Math.max(climateSample.seaLevelTemperatureK, 40));
  // source: dynamic viscosity of air ~1.8e-5 Pa s divided by density
  const kinematicViscosityM2S = 1.8e-5 / Math.max(airDensity, 1e-4);
  const landRough = climateSample.seaShare > 0.5 ? 0 : world.landRoughnessM;
  const { frictionSpeedMS, roughnessM } = surfaceDrag(Math.max(speed10mMS, 0.05), world.gravityMS2, kinematicViscosityM2S, landRough);

  const mixedDepthM = clampValue(
    (420 + 68 * speed10mMS + 220 * (1 - stormOut.anticycloneCalm)) * (world.meanTemperatureK / 288) * (9.81 / world.gravityMS2),
    180,
    4800,
  );
  const invObukhovM = clampValue(
    (stormOut.anticycloneCalm * 0.015 - 0.012 * (1 - climateSample.seaShare)) / Math.max(frictionSpeedMS * frictionSpeedMS + 0.04, 0.04),
    -0.08,
    0.04,
  );

  const profileRatio = boundaryLayerSpeedFactor(altitudeM, frictionSpeedMS, roughnessM, invObukhovM, mixedDepthM);
  const spinSign = world.sky.spinWay;
  // source: Ekman spiral veering ~18 deg across boundary layer (Holton; planet-wind wind.ts)
  const ekmanTurnRad = -0.31 * clamp01(altitudeM / mixedDepthM) * Math.sign(spinSign * d[2]) * smoothRange(0, 0.15, Math.abs(d[2]));
  const cosTurn = Math.cos(ekmanTurnRad);
  const sinTurn = Math.sin(ekmanTurnRad);
  const crossDir = cross3(d, wind10Tan);
  const turnedMean: Vector3 = [
    profileRatio * (wind10Tan[0] * cosTurn + crossDir[0] * sinTurn),
    profileRatio * (wind10Tan[1] * cosTurn + crossDir[1] * sinTurn),
    profileRatio * (wind10Tan[2] * cosTurn + crossDir[2] * sinTurn),
  ];

  const jetTan = jetStreamAloftMS(world, d, altitudeM, moment);
  const meanTan = tangentProject([
    turnedMean[0] + jetTan[0],
    turnedMean[1] + jetTan[1],
    turnedMean[2] + jetTan[2],
  ], d);

  const orographicUpMS = clampValue(speed10mMS * climateSample.upwindSlope * 0.18, -1.5, 3.5) * smoothRange(4000, 300, altitudeM);
  const frontalUpMS = 0.18 * front.frontalLift * smoothRange(0, 600, altitudeM) * smoothRange(11000, 4000, altitudeM);
  const subsidenceMS = -0.025 * stormOut.anticycloneCalm * smoothRange(200, 1800, altitudeM);
  const upMS = orographicUpMS + frontalUpMS + subsidenceMS;

  const gustOut = includeGusts
    ? turbulentGustAt(
      world, d, altitudeM, moment, meanTan, frictionSpeedMS, invObukhovM, mixedDepthM, detailM, options.includeVerticalGust ?? false,
    )
    : { gustMS: [0, 0, 0] as Vector3, unresolvedRmsMS: frictionSpeedMS * 2.1 };

  const velocityMS: Vector3 = [
    meanTan[0] + gustOut.gustMS[0] + d[0] * upMS,
    meanTan[1] + gustOut.gustMS[1] + d[1] * upMS,
    meanTan[2] + gustOut.gustMS[2] + d[2] * upMS,
  ];
  const [eastMS, northMS] = tangentToEastNorth(d, velocityMS);

  const jetAt6km = jetStreamAloftMS(world, d, 6000, moment);
  const shear6kmMS = Math.hypot(jetAt6km[0], jetAt6km[1], jetAt6km[2]);

  return succeeded({
    velocityMS,
    meanMS: meanTan,
    gustMS: gustOut.gustMS,
    eastMS,
    northMS,
    upMS,
    speedMS: Math.hypot(eastMS, northMS, upMS),
    speed10mMS,
    frictionSpeedMS,
    roughnessM,
    invObukhovM,
    mixedDepthM,
    unresolvedGustRmsMS: gustOut.unresolvedRmsMS,
    shearPerS: shear6kmMS / 6000,
    seaShare: climateSample.seaShare,
    pressureAnomalyPa: stormOut.pressureAnomalyPa,
    anticycloneCalm: stormOut.anticycloneCalm,
  });
}
