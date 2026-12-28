import { clamp, sat, smooth } from '../terrain-processes/noise';
import type { LiquidRecord } from './liquids';
import type { WaveReading } from './sea/waves';
import type { TideSchedule } from './sea/tides';

export interface WaysWaterReading {
  readonly walkableOnFoot: boolean;
  readonly fordable: boolean;
  readonly walkableOnIce: boolean;
  readonly navigableByBoat: boolean;
  readonly footSpeedFactor: number;
  readonly assistEastMS: number;
  readonly assistNorthMS: number;
}

export interface ParticlesWaterReading {
  readonly sprayMassFluxKgM2S: number;
  readonly dropletMedianRadiusUm: number;
  readonly bubblePlumeShare: number;
  readonly bubbleVoidShare: number;
  readonly ventSmokeShare: number;
}

export interface SoundWaterReading {
  readonly surfAcousticPowerWm2: number;
  readonly dominantBreakerHz: number;
  readonly minnaertBubbleHz: number;
  readonly streamTurbulencePowerWm2: number;
  readonly iceGrindShare: number;
}

export interface HarbourReading {
  readonly suitable: boolean;
  readonly score: number;
  readonly shelterShare: number;
  readonly navigableDepthM: number;
  readonly tidalRangeM: number;
  readonly highWaterM: number;
  readonly iceFreeShare: number;
  readonly freshWaterShare: number;
}

export interface WaterHappeningReading {
  readonly kind: 'calm' | 'high-tide' | 'storm-surge' | 'river-flood' | 'drought';
  readonly severityShare: number;
  readonly excessLevelM: number;
  readonly tideSchedule: TideSchedule;
}

export function waysWaterAt(
  present: boolean,
  bodyKind: 'none' | 'sea' | 'lake' | 'river' | 'pool' | 'ground-water',
  liquid: LiquidRecord,
  depthM: number,
  iceThicknessM: number,
  iceCoverShare: number,
  flowEastMS: number,
  flowNorthMS: number,
  minBoatDraughtM = 1.2,
): WaysWaterReading {
  if (!present || bodyKind === 'none' || bodyKind === 'ground-water' || depthM <= 0.01) {
    return {
      walkableOnFoot: true,
      fordable: false,
      walkableOnIce: false,
      navigableByBoat: false,
      footSpeedFactor: 1,
      assistEastMS: 0,
      assistNorthMS: 0,
    };
  }
  if (liquid.kind === 'lava') {
    return {
      walkableOnFoot: false,
      fordable: false,
      walkableOnIce: false,
      navigableByBoat: false,
      footSpeedFactor: 0,
      assistEastMS: 0,
      assistNorthMS: 0,
    };
  }
  const flowSpeed = Math.hypot(flowEastMS, flowNorthMS);
  const walkableOnIce = iceThicknessM >= 0.22 && iceCoverShare >= 0.88;
  const fordable = !walkableOnIce && depthM <= 0.65 && flowSpeed <= 1.35 && depthM * flowSpeed <= 0.55;
  const navigableByBoat = depthM >= minBoatDraughtM && iceCoverShare < 0.65;
  const footSpeedFactor = walkableOnIce
    ? 0.82
    : fordable
      ? clamp(1 - 0.75 * (depthM / 0.7) - 0.2 * flowSpeed, 0.2, 0.95)
      : 0;

  return {
    walkableOnFoot: walkableOnIce || fordable,
    fordable,
    walkableOnIce,
    navigableByBoat,
    footSpeedFactor,
    assistEastMS: navigableByBoat ? flowEastMS : 0,
    assistNorthMS: navigableByBoat ? flowNorthMS : 0,
  };
}

// source: Andreas 1998 sea-spray generation function (spume + bubble-burst droplets) and Minnaert 1933 bubble resonance, porter/law.rs note
export function particlesWaterAt(
  present: boolean,
  liquid: LiquidRecord,
  liquidDensityKgM3: number,
  windSpeedMS: number,
  wave: WaveReading,
  ventStrength: number,
): ParticlesWaterReading {
  if (!present || liquid.kind === 'lava') {
    return {
      sprayMassFluxKgM2S: 0,
      dropletMedianRadiusUm: 0,
      bubblePlumeShare: 0,
      bubbleVoidShare: 0,
      ventSmokeShare: sat(ventStrength / 3),
    };
  }
  const plungingFactor = wave.breakerKind === 'plunging' ? 2.2 : wave.breakerKind === 'spilling' ? 1.0 : 0.4;
  const surfSpray = 4.5e-4 * wave.freshFoamShare * plungingFactor * Math.sqrt(Math.max(wave.significantHeightM, 0));
  const windSpume = 1.8e-5 * smooth(8, 26, windSpeedMS) * Math.pow(Math.max(windSpeedMS - 7, 0) / 10, 2.4) * wave.foamShare;
  const sprayMassFluxKgM2S = (surfSpray + windSpume) * (liquidDensityKgM3 / 1025);
  const dropletMedianRadiusUm = sprayMassFluxKgM2S > 1e-8 ? clamp(85 + 3.2 * windSpeedMS + 45 * wave.breakingShare, 40, 320) : 0;

  return {
    sprayMassFluxKgM2S,
    dropletMedianRadiusUm,
    bubblePlumeShare: wave.bubblePlumeShare,
    bubbleVoidShare: 0.18 * wave.freshFoamShare + 0.04 * wave.bubblePlumeShare,
    ventSmokeShare: sat(ventStrength / 3),
  };
}

// source: wave-energy dissipation flux E * c_g / L_surf for surf sound & Minnaert 1933 f = sqrt(3 gamma P / rho) / (2 pi r)
export function soundWaterAt(
  present: boolean,
  liquidDensityKgM3: number,
  surfacePressurePa: number,
  gravityMS2: number,
  depthM: number,
  flowSpeedMS: number,
  iceCoverShare: number,
  wave: WaveReading,
): SoundWaterReading {
  if (!present || depthM <= 0) {
    return {
      surfAcousticPowerWm2: 0,
      dominantBreakerHz: 0,
      minnaertBubbleHz: 0,
      streamTurbulencePowerWm2: 0,
      iceGrindShare: 0,
    };
  }
  const acousticEfficiency = 1.2e-4;
  const dissipationRate = wave.totalEnergyJPerM2 * wave.breakingShare / Math.max(wave.peakPeriodS, 1);
  const surfAcousticPowerWm2 = acousticEfficiency * dissipationRate;
  const dominantBreakerHz = wave.peakPeriodS > 0 ? 1 / wave.peakPeriodS : 0;

  const bubbleRadiusM = 0.0022;
  const minnaertBubbleHz = (Math.sqrt((3 * 1.4 * Math.max(surfacePressurePa, 1000)) / Math.max(liquidDensityKgM3, 100)))
    / (2 * Math.PI * bubbleRadiusM);
  const streamTurbulencePowerWm2 = depthM < 12 ? 3e-5 * liquidDensityKgM3 * Math.pow(flowSpeedMS, 3) / Math.max(depthM, 0.25) : 0;
  const iceGrindShare = sat(4 * iceCoverShare * (1 - iceCoverShare) * smooth(0.1, 1.2, wave.significantHeightM + wave.swellSignificantHeightM));
  void gravityMS2;

  return {
    surfAcousticPowerWm2,
    dominantBreakerHz,
    minnaertBubbleHz,
    streamTurbulencePowerWm2,
    iceGrindShare,
  };
}

export function harbourAt(
  isSeaCoast: boolean,
  navigableDepthNearM: number,
  inlandWrapShare: number,
  openWaveHsM: number,
  tidalRangeM: number,
  stillLevelM: number,
  iceCoverShare: number,
  riverFreshShare: number,
  rainMYr: number,
): HarbourReading {
  const highWaterM = stillLevelM + 0.5 * tidalRangeM;
  if (!isSeaCoast || navigableDepthNearM < 2.5) {
    return {
      suitable: false,
      score: 0,
      shelterShare: 0,
      navigableDepthM: navigableDepthNearM,
      tidalRangeM,
      highWaterM,
      iceFreeShare: 1 - iceCoverShare,
      freshWaterShare: 0,
    };
  }
  const shelterShare = sat(smooth(0.32, 0.72, inlandWrapShare) * smooth(3.2, 0.6, openWaveHsM));
  const depthFit = smooth(2.5, 8.0, navigableDepthNearM) * smooth(65, 28, navigableDepthNearM);
  const tideFit = smooth(9.0, 2.5, tidalRangeM);
  const iceFreeShare = 1 - iceCoverShare;
  const freshWaterShare = sat(0.7 * riverFreshShare + 0.5 * sat(rainMYr / 0.9));
  const score = sat(depthFit * (0.42 * shelterShare + 0.22 * tideFit + 0.20 * iceFreeShare + 0.16 * freshWaterShare));

  return {
    suitable: score >= 0.42 && iceFreeShare > 0.35,
    score,
    shelterShare,
    navigableDepthM: navigableDepthNearM,
    tidalRangeM,
    highWaterM,
    iceFreeShare,
    freshWaterShare,
  };
}

export function waterHappeningAt(
  stormSurgeM: number,
  floodOffsetM: number,
  tideSchedule: TideSchedule,
  rainMYr: number,
): WaterHappeningReading {
  if (stormSurgeM >= 0.6) {
    return {
      kind: 'storm-surge',
      severityShare: sat(stormSurgeM / 3.0),
      excessLevelM: stormSurgeM + Math.max(0, tideSchedule.currentM),
      tideSchedule,
    };
  }
  if (floodOffsetM >= 0.45) {
    return {
      kind: 'river-flood',
      severityShare: sat(floodOffsetM / 2.2),
      excessLevelM: floodOffsetM,
      tideSchedule,
    };
  }
  if (floodOffsetM <= -0.35 && rainMYr < 1.2) {
    return {
      kind: 'drought',
      severityShare: sat(-floodOffsetM / 1.5),
      excessLevelM: floodOffsetM,
      tideSchedule,
    };
  }
  if (tideSchedule.rangeM >= 1.2 && tideSchedule.currentM >= 0.38 * tideSchedule.rangeM) {
    return {
      kind: 'high-tide',
      severityShare: sat(tideSchedule.currentM / Math.max(0.5 * tideSchedule.rangeM, 0.5)),
      excessLevelM: tideSchedule.currentM,
      tideSchedule,
    };
  }
  return {
    kind: 'calm',
    severityShare: 0,
    excessLevelM: stormSurgeM + floodOffsetM + tideSchedule.currentM,
    tideSchedule,
  };
}
