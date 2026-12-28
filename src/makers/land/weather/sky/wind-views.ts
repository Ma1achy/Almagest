import { stream } from '../../../../core/stream/index';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { seconds, steps, window, type Moment } from '../../../../universe/time/clock';
import { clamp01, cross3, dot3, drawUnit, unit3 } from '../math';
import type { WeatherWorld } from '../records';
import type { WindSample } from './wind';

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
  // source: Kaimal spectral wave sum & harmonic spring transfer function (fauna/motion/rust/src/wind.rs)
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
