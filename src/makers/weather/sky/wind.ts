import { hourAngleAt, summerAt } from '../sun';
import { stream } from '../../../core/stream/index';
import type { Vector3 } from '../../../core/light/sunlight';
import { seconds, steps, window, type Moment } from '../../../universe/time/clock';
import { giantWeatherAt } from '../giants';
import {
  advectedStreamCurl,
  clamp01,
  clampValue,
  cross3,
  dot3,
  drawUnit,
  eastNorthToTangent,
  lerpValue,
  smoothRange,
  sphereNoiseWithGrad3,
  tangentProject,
  tangentToEastNorth,
  tropopauseHeightM,
  unit3,
  windowSeed,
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
import { succeeded, type Result } from '../../../core/result';
import type { WeatherError } from '../faults';
import {
  activeStormsAt,
  dominantFrontAt,
  rossbyRadiusM,
  stormVelocityAt,
  type StormRecord,
} from './storms';

// source: sea breeze is strongest some three hours after noon (Simpson 1994)
const BREEZE_AFTER_NOON_RAD = 0.8;
// source: von Karman constant for turbulent boundary layers (Kaimal & Finnigan 1994)
const VON_KARMAN = 0.4;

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

export interface CloudWindView {
  readonly velocityMS: Vector3;
  readonly eastMS: number;
  readonly northMS: number;
  readonly upMS: number;
  readonly shearPerS: number;
}

export interface WaveWindView {
  readonly speed10mMS: number;
  readonly frictionSpeedMS: number;
  readonly roughnessM: number;
  readonly gustSpeedMS: number;
  readonly eastMS: number;
  readonly northMS: number;
  readonly invObukhovM: number;
}

export interface SandWindView {
  readonly frictionSpeedMS: number;
  readonly thresholdFrictionSpeedMS: number;
  readonly saltationExcessMS: number;
  readonly dustUpliftIntensity: number;
}

export interface PlantWindView {
  readonly instantMS: Vector3;
  readonly feltMS: Vector3;
  readonly vogelPushMS: Vector3;
}

export interface ParticleWindView {
  readonly velocityMS: Vector3;
  readonly speedMS: number;
  readonly upMS: number;
}

export function surfaceDrag(
  speed10mMS: number,
  gravityMS2: number,
  kinematicViscosityM2S: number,
  landRoughnessM: number,
): { frictionSpeedMS: number; roughnessM: number } {
  // source: Charnock (1955) sea surface roughness z0 = 0.014 u*^2 / g + 0.11 nu / u* (planet-wind wind.ts)
  let uStar = 0.035 * speed10mMS + 1e-5;
  let z0 = landRoughnessM;
  for (let i = 0; i < 8; i++) {
    if (landRoughnessM <= 0) {
      z0 = Math.min((0.014 * uStar * uStar) / gravityMS2 + (0.11 * kinematicViscosityM2S) / Math.max(uStar, 1e-5), 0.0033);
    }
    uStar = (VON_KARMAN * speed10mMS) / Math.log(10 / Math.max(z0, 1e-6) + 1);
  }
  return { frictionSpeedMS: uStar, roughnessM: z0 };
}

export function busingerDyerPsiM(altitudeM: number, invObukhovM: number): number {
  // source: Businger et al. (1971) & Dyer (1974) surface-layer stability correction
  const zeta = altitudeM * invObukhovM;
  if (zeta >= 0) return -5 * Math.min(zeta, 1);
  const x = (1 - 16 * Math.max(zeta, -5)) ** 0.25;
  return 2 * Math.log((1 + x) / 2) + Math.log((1 + x * x) / 2) - 2 * Math.atan(x) + Math.PI / 2;
}

export function boundaryLayerSpeedFactor(
  altitudeM: number,
  frictionSpeedMS: number,
  roughnessM: number,
  invObukhovM: number,
  mixedDepthM: number,
): number {
  const surfaceTop = Math.max(0.1 * mixedDepthM, 15);
  const evalAt = (z: number): number => {
    const y = Math.min(Math.max(z, roughnessM), surfaceTop);
    const logTerm = (frictionSpeedMS / VON_KARMAN) * Math.max(Math.log((y + roughnessM) / roughnessM) - busingerDyerPsiM(y, invObukhovM), 0);
    if (z <= surfaceTop) return logTerm;
    const q = Math.min((z - surfaceTop) / Math.max(mixedDepthM - surfaceTop, 10), 1);
    return logTerm + (frictionSpeedMS / VON_KARMAN) * 0.315 * (1 - (1 - q) * (1 - q));
  };
  const at10 = Math.max(evalAt(10), 1e-4);
  return evalAt(altitudeM) / at10;
}

export function kaimalBandVariance(lambdaLowM: number, lambdaHighM: number, altitudeM: number): number {
  // source: Kaimal et al. (1972) longitudinal turbulence spectrum integral (planet-wind wind.ts)
  const cdf = (wavelengthM: number) => (105 / 33) * 1.5 * (1 - (1 + (33 * altitudeM) / Math.max(wavelengthM, 0.1)) ** (-2 / 3));
  return Math.max(0, cdf(lambdaLowM) - cdf(lambdaHighM));
}

function synopticWaveWind(world: WeatherWorld, dir: Vector3, moment: Moment): Vector3 {
  const rd = rossbyRadiusM(world);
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
    const factor = amp * speeds[q]! * jetScale;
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

  const summer = summerAt(world, moment) * (sinLat < 0 ? -1 : 1);
  const peakJetMS = 38 * clampValue((starFluxWm2(world) / 1361) ** 0.25 * (101325 / Math.max(world.surfacePressurePa, 500)) ** 0.12, 0.3, 2.5);
  const zonalMS = lerpValue(-6, peakJetMS, belt) * (1 - 0.22 * summer) * jetVertical * Math.sqrt(Math.max(0, 1 - sinLat * sinLat));
  return eastNorthToTangent(dir, world.sky.spinWay * zonalMS, 0);
}

function turbulentGustAt(
  world: WeatherWorld,
  dir: Vector3,
  altitudeM: number,
  moment: Moment,
  meanVelMS: Vector3,
  frictionSpeedMS: number,
  invObukhovM: number,
  mixedDepthM: number,
  detailM: number,
  includeVertical: boolean,
): { gustMS: Vector3; unresolvedRmsMS: number } {
  const speed = Math.hypot(meanVelMS[0], meanVelMS[1], meanVelMS[2]);
  const safeZ = Math.max(altitudeM, 2);
  const heatFactor = invObukhovM < 0
    ? Math.cbrt(1 - (mixedDepthM * invObukhovM) / 24)
    : Math.max(0.55, 1 - 6 * invObukhovM);
  const aloftFade = smoothRange(mixedDepthM * 2.4, mixedDepthM * 0.85, altitudeM);

  let gx = 0;
  let gy = 0;
  let gz = 0;
  let unresolvedVar = 0;
  let wavelengthM = Math.max(2 * mixedDepthM, 400);
  const minLambda = Math.max(4, detailM * 0.5);
  const meanRefSpeed = Math.max(speed, 1.5);

  for (let octave = 0; octave < 10 && wavelengthM > 4; octave++, wavelengthM *= 0.5) {
    const bandVar = frictionSpeedMS * frictionSpeedMS
      * (kaimalBandVariance(wavelengthM / 1.414, wavelengthM * 1.414, Math.min(safeZ, 0.1 * mixedDepthM)) + (octave < 2 ? 0.45 : 0))
      * heatFactor * heatFactor
      * (0.18 + 0.82 * aloftFade);
    const visible = smoothRange(1.5, 3.0, wavelengthM / Math.max(detailM, 0.2));
    if (visible < 1) unresolvedVar += (1 - visible * visible) * bandVar;
    if (visible <= 0 || wavelengthM < minLambda) continue;

    const lifeS = clampValue((3 * wavelengthM) / (0.12 * meanRefSpeed), 4, 3600);
    const lifeTicks = steps(lifeS);
    const halfTicks = lifeTicks >> 1n;
    const freq = (world.radiusM + altitudeM) / wavelengthM;
    const sigma = Math.sqrt(bandVar);

    for (let gen = 0; gen < 2; gen++) {
      const win = window(moment, lifeTicks, gen === 0 ? 0n : halfTicks);
      const weight = Math.sin(Math.PI * win.share);
      if (weight < 1e-3) continue;
      const ageS = (win.share - 0.5) * lifeS;
      const shiftX = (meanVelMS[0] * ageS) / wavelengthM;
      const shiftY = (meanVelMS[1] * ageS) / wavelengthM;
      const shiftZ = (meanVelMS[2] * ageS) / wavelengthM;
      const px = dir[0] * freq - shiftX + 7.1 * octave;
      const py = dir[1] * freq - shiftY - 4.3 * octave;
      const pz = dir[2] * freq - shiftZ + 2.9 * gen;
      const seed = windowSeed(world.seed, `weather.gust.${octave}`, win.number, gen);
      const sample = sphereNoiseWithGrad3(px, py, pz, seed);
      const curl = cross3(dir, sample.grad);
      const amp = (sigma * visible * weight) / 2.6;
      gx += curl[0] * amp;
      gy += curl[1] * amp;
      gz += curl[2] * amp;
      if (includeVertical) {
        const verticalAmp = 0.42 * sigma * visible * weight * smoothRange(0, 25, altitudeM) * sample.value;
        gx += dir[0] * verticalAmp;
        gy += dir[1] * verticalAmp;
        gz += dir[2] * verticalAmp;
      }
    }
  }

  return { gustMS: [gx, gy, gz], unresolvedRmsMS: Math.sqrt(Math.max(0, unresolvedVar)) };
}

export function windAt(
  world: WeatherWorld,
  climate: ClimateMean,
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

  const climateSample = options.climateSample ?? climate.sampleAt(d, moment);
  const active = options.storms ? succeeded(options.storms) : activeStormsAt(world, climate, moment);
  if (!active.ok) return active;
  const storms = active.value;

  const baseMeanTan = eastNorthToTangent(d, climateSample.meanWindEastMS, climateSample.meanWindNorthMS);
  const waveTan = synopticWaveWind(world, d, moment);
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
      world,
      d,
      altitudeM,
      moment,
      meanTan,
      frictionSpeedMS,
      invObukhovM,
      mixedDepthM,
      detailM,
      options.includeVerticalGust ?? false,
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

export function windForClouds(sample: WindSample): CloudWindView {
  return {
    velocityMS: sample.meanMS,
    eastMS: sample.eastMS,
    northMS: sample.northMS,
    upMS: sample.upMS,
    shearPerS: sample.shearPerS,
  };
}

export function windForWaves(sample: WindSample): WaveWindView {
  const gustSpeedMS = Math.hypot(
    sample.meanMS[0] + sample.gustMS[0],
    sample.meanMS[1] + sample.gustMS[1],
    sample.meanMS[2] + sample.gustMS[2],
  );
  return {
    speed10mMS: sample.speed10mMS,
    frictionSpeedMS: sample.frictionSpeedMS,
    roughnessM: sample.roughnessM,
    gustSpeedMS,
    eastMS: sample.eastMS,
    northMS: sample.northMS,
    invObukhovM: sample.invObukhovM,
  };
}

export function windForSand(
  sample: WindSample,
  world: WeatherWorld,
  airDensityKgM3: number,
  grainDiameterM = 1.8e-4,
  grainDensityKgM3 = 2650,
): SandWindView {
  // source: Bagnold (1941) & Kok (2010) fluid/impact threshold friction velocity for saltation
  const thresholdFluid = 0.1 * Math.sqrt((grainDensityKgM3 / Math.max(airDensityKgM3, 1e-4)) * world.gravityMS2 * grainDiameterM);
  const excess = Math.max(0, sample.frictionSpeedMS - thresholdFluid);
  const uplift = clamp01((excess / Math.max(thresholdFluid, 0.05)) * world.dustSupply * (1 - sample.seaShare));
  return {
    frictionSpeedMS: sample.frictionSpeedMS,
    thresholdFrictionSpeedMS: thresholdFluid,
    saltationExcessMS: excess,
    dustUpliftIntensity: uplift,
  };
}

export function windForPlants(
  sample: WindSample,
  worldSeed: number,
  localPosM: Vector3,
  canopyHeightM: number,
  naturalFreqHz: number,
  dampingRatio: number,
  moment: Moment,
): PlantWindView {
  // source: Kaimal spectral wave sum & harmonic spring transfer function (fauna/motion/core/src/wind.rs)
  const meanSpeed = Math.hypot(sample.meanMS[0], sample.meanMS[1], sample.meanMS[2]);
  const safeSpeed = Math.max(meanSpeed, 0.25);
  const forward: Vector3 = meanSpeed > 1e-4
    ? [sample.meanMS[0] / meanSpeed, sample.meanMS[1] / meanSpeed, sample.meanMS[2] / meanSpeed]
    : [1, 0, 0];
  const refUp: Vector3 = Math.abs(forward[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const side = unit3(cross3(refUp, forward));
  const waveCount = 16;
  const topLambda = 320;
  const lowLambda = Math.max(1.2, 2.2 * canopyHeightM);
  const rootSeed = stream(worldSeed, 'weather.plant.waves', 0);

  let energySum = 0;
  const waveK: Vector3[] = [];
  const waveOmega: number[] = [];
  const waveAmp: Vector3[] = [];
  const wavePhase: number[] = [];

  for (let i = 0; i < waveCount; i++) {
    const u = (i + 0.15 + 0.7 * drawUnit(rootSeed, i)) / waveCount;
    const lambda = topLambda * (lowLambda / topLambda) ** u;
    const freqNorm = 10 / lambda;
    let energy = freqNorm / (1 + 33 * freqNorm) ** (5 / 3);
    const canopyRoll = Math.log(lambda / (4 * Math.max(canopyHeightM, 0.1))) / 0.6;
    energy += 0.03 * Math.exp(-canopyRoll * canopyRoll);
    const amp = Math.sqrt(energy);
    energySum += 0.5 * amp * amp;

    const skew = 0.55 * (2 * drawUnit(rootSeed, 100 + i) - 1) * (1 + 0.5 * u);
    const cosS = Math.cos(skew);
    const sinS = Math.sin(skew);
    const dirK: Vector3 = [
      forward[0] * cosS + side[0] * sinS,
      forward[1] * cosS + side[1] * sinS,
      forward[2] * cosS + side[2] * sinS,
    ];
    const kMag = (2 * Math.PI) / lambda;
    waveK.push([dirK[0] * kMag, dirK[1] * kMag, dirK[2] * kMag]);
    const ownBeat = 0.1 * ((2 * Math.PI * safeSpeed) / lambda) * (2 * drawUnit(rootSeed, 200 + i) - 1);
    waveOmega.push(((2 * Math.PI) / lambda) * safeSpeed * 1.25 + ownBeat);
    const sideShare = 0.45 * (2 * drawUnit(rootSeed, 300 + i) - 1);
    waveAmp.push([
      (forward[0] + side[0] * sideShare) * amp,
      (forward[1] + side[1] * sideShare) * amp,
      (forward[2] + side[2] * sideShare) * amp,
    ]);
    wavePhase.push(2 * Math.PI * drawUnit(rootSeed, 400 + i));
  }

  const gustRms = Math.max(2.2 * sample.frictionSpeedMS, 0.05);
  const norm = gustRms / Math.sqrt(Math.max(energySum, 1e-6));
  const wrappedS = seconds(moment - window(moment, steps(86400)).number * steps(86400));

  let instX = sample.meanMS[0];
  let instY = sample.meanMS[1];
  let instZ = sample.meanMS[2];
  let feltX = sample.meanMS[0];
  let feltY = sample.meanMS[1];
  let feltZ = sample.meanMS[2];

  const omega0 = 2 * Math.PI * Math.max(naturalFreqHz, 0.05);
  for (let i = 0; i < waveCount; i++) {
    const k = waveK[i]!;
    const omega = waveOmega[i]!;
    const amp = waveAmp[i]!;
    const arg = dot3(k, localPosM) - omega * wrappedS + wavePhase[i]!;
    const c = Math.cos(arg);
    instX += amp[0] * norm * c;
    instY += amp[1] * norm * c;
    instZ += amp[2] * norm * c;

    const r = omega / omega0;
    const realPart = 1 - r * r;
    const imagPart = 2 * dampingRatio * r;
    const gain = 1 / Math.hypot(realPart, imagPart);
    const lag = Math.atan2(imagPart, realPart);
    const cf = Math.cos(arg + lag) * gain;
    feltX += amp[0] * norm * cf;
    feltY += amp[1] * norm * cf;
    feltZ += amp[2] * norm * cf;
  }

  // source: Vogel (1989) flexible-plant drag reconfiguration law
  const feltSpeed = Math.hypot(feltX, feltY, feltZ);
  const vogelScale = feltSpeed / (1 + feltSpeed / 14);
  return {
    instantMS: [instX, instY, instZ],
    feltMS: [feltX, feltY, feltZ],
    vogelPushMS: [feltX * vogelScale, feltY * vogelScale, feltZ * vogelScale],
  };
}

export function windForParticles(sample: WindSample): ParticleWindView {
  return {
    velocityMS: sample.velocityMS,
    speedMS: sample.speedMS,
    upMS: sample.upMS,
  };
}
