import { log } from '../../../core/math/det';
import { byName } from '../../../core/random/chain';
import { seconds, steps, window, type Moment } from '../../../universe/time/clock';
import type { ParticleSourceRecord, Vector3M } from './types';

export interface SettledMatterReading {
  readonly sourceAddress: string;
  readonly massKgPerM2: number;
  readonly thicknessM: number;
  readonly lastDepositedAgeS: number | null;
  readonly driftOffsetM: readonly [eastM: number, northM: number];
  readonly windowsEvaluated: number;
}

const lengthOf = (...parts: readonly number[]): number => Math.sqrt(parts.reduce((sum, part) => sum + part * part, 0));

export function meanParticleMassKg(source: ParticleSourceRecord): number {
  const [dMin, dMax] = source.parts.body.diameterRangeM;
  // source: Fourth-order moment over uniform diameter distribution [dMin, dMax]: E[d^3] = (dMin^3 + dMin^2*dMax + dMin*dMax^2 + dMax^3) / 4
  const meanCubeD = 0.25 * (dMin + dMax) * (dMin * dMin + dMax * dMax);
  const shapeFactor = source.parts.body.flatPlate ? 0.18 : 1;
  return source.parts.body.particleDensityKgM3 * (Math.PI / 6) * meanCubeD * shapeFactor;
}

export function meanParticleCoverM2(source: ParticleSourceRecord): number {
  const [dMin, dMax] = source.parts.body.diameterRangeM;
  // source: E[d^2] over uniform [dMin, dMax] = (dMin^2 + dMin*dMax + dMax^2) / 3; Cauchy 1841 random flat plate factor 0.5
  const meanSquareD = (dMin * dMin + dMin * dMax + dMax * dMax) / 3;
  const orientFactor = source.parts.body.flatPlate ? 0.5 : 1;
  return (Math.PI / 4) * meanSquareD * orientFactor;
}

export function settledMatterAt(
  source: ParticleSourceRecord,
  now: Moment,
  options: {
    readonly windowS?: number;
    readonly historyWindows?: number;
    readonly ambientTemperatureK?: number;
    readonly rateShareAtMoment?: (sampleMoment: Moment) => number;
  } = {},
): SettledMatterReading {
  const {
    windowS = 900,
    historyWindows = 64,
    ambientTemperatureK = 268,
    rateShareAtMoment,
  } = options;
  const fallSpeed = Math.max(0.05, source.parts.body.terminalSpeedMps);
  const fallHeightM = Math.max(0.1, source.originM[2] - source.surface.groundHeightAtOriginM);
  const fallTimeS = fallHeightM / fallSpeed;
  const driftOffsetM: readonly [number, number] = [
    source.wind.referenceWindMps[0] * fallTimeS,
    source.wind.referenceWindMps[1] * fallTimeS,
  ];
  if (!source.parts.body.settlesOnGround || (source.surface.waterLevelM !== null && source.surface.waterLevelM > source.surface.groundHeightAtOriginM)) {
    return { sourceAddress: source.address, massKgPerM2: 0, thicknessM: 0, lastDepositedAgeS: null, driftOffsetM, windowsEvaluated: 0 };
  }

  const areaM2 = Math.max(0.25, 4 * source.parts.emission.halfExtentM[0] * source.parts.emission.halfExtentM[1]);
  const massPerParticleKg = meanParticleMassKg(source);
  const windowTicks = steps(windowS);
  const currentWin = window(now, windowTicks);
  const windSpeed = lengthOf(source.wind.referenceWindMps[0], source.wind.referenceWindMps[1]);
  const windFriction = 0.4 * windSpeed / log(10 / Math.max(0.001, source.wind.roughnessLengthM || 0.02));
  const threshold = source.parts.body.resuspensionThresholdMps;
  // source: Bagnold 1941 saltation erosion flux Q_s ~ (rho_air / g) * u_* * (u_*^2 - u_*t^2) divided by cell fetch width
  const gravMag = Math.max(0.1, lengthOf(...source.gravityMps2));
  const fetchM = Math.max(1, 2 * source.parts.emission.halfExtentM[0]);
  const blowLossKgM2PerS = windFriction > threshold
    ? (source.fluidDensityKgM3 / gravMag) * windFriction * (windFriction * windFriction - threshold * threshold) / fetchM
    : 0;
  // source: Degree-day melt 4 mm water equiv / (day * K) = 4.63e-5 kg m-2 s-1 K-1 (ground.rs:81)
  const meltPointK = source.parts.body.meltsAboveK;
  const warmExcessK = meltPointK !== null ? Math.max(0, ambientTemperatureK - meltPointK) : 0;
  const meltLossKgM2PerS = 4.63e-5 * warmExcessK;

  let massKgPerM2 = 0;
  let lastDepositedMoment: Moment | null = null;
  const startWin = currentWin.number - BigInt(historyWindows);

  for (let w = startWin; w <= currentWin.number; w++) {
    const isPartial = w === currentWin.number;
    const spanS = isPartial ? currentWin.share * windowS : windowS;
    if (spanS <= 0) continue;
    const midMoment = w * windowTicks + steps(0.5 * spanS);
    if (midMoment < source.epoch) continue;
    if (source.durationS !== null && midMoment > source.epoch + steps(source.durationS)) {
      massKgPerM2 = Math.max(0, massKgPerM2 - (blowLossKgM2PerS + meltLossKgM2PerS) * spanS);
      continue;
    }
    const memoryTaper = w < startWin + 8n ? Number(w - startWin + 1n) / 8 : 1;
    const share = rateShareAtMoment ? Math.min(1, Math.max(0, rateShareAtMoment(midMoment))) : source.activeRateShare;
    const fluxKgM2PerS = (source.peakRatePerS * share * massPerParticleKg) / areaM2;
    const added = fluxKgM2PerS * spanS * memoryTaper;
    if (added > 1e-9) lastDepositedMoment = midMoment;
    massKgPerM2 = Math.max(0, massKgPerM2 + added - (blowLossKgM2PerS + meltLossKgM2PerS) * spanS);
  }

  const bedDensity = Math.max(10, source.parts.body.packedBedDensityKgM3);
  const thicknessM = massKgPerM2 / bedDensity;
  const lastDepositedAgeS = lastDepositedMoment === null ? null : Math.max(0, seconds(now - lastDepositedMoment));
  return {
    sourceAddress: source.address,
    massKgPerM2,
    thicknessM,
    lastDepositedAgeS,
    driftOffsetM,
    windowsEvaluated: historyWindows + 1,
  };
}

export function splashSourceOf(parent: ParticleSourceRecord): ParticleSourceRecord | null {
  if (!parent.parts.termination.makesSplash || parent.activeRateShare <= 0) return null;
  const surfaceZ = parent.surface.waterLevelM !== null
    ? Math.max(parent.surface.groundHeightAtOriginM, parent.surface.waterLevelM)
    : parent.surface.groundHeightAtOriginM;
  const impactSpeed = Math.max(1.5, parent.parts.body.terminalSpeedMps || lengthOf(...parent.parts.emission.initialVelocityMps));
  const crownSpeed = Math.min(4.5, 0.28 * impactSpeed);
  const [minD, maxD] = parent.parts.body.diameterRangeM;
  const originM: Vector3M = [parent.originM[0], parent.originM[1], surfaceZ + 0.015];
  return {
    ...parent,
    address: `${parent.address}/splash`,
    seed: byName(parent.seed, 'part', 'splash'),
    designId: `${parent.designId}-splash`,
    peakRatePerS: parent.peakRatePerS * 2.5,
    originM,
    parts: {
      ...parent.parts,
      emission: {
        ...parent.parts.emission,
        halfExtentM: [parent.parts.emission.halfExtentM[0], parent.parts.emission.halfExtentM[1], 0.01],
        initialVelocityMps: [0, 0, crownSpeed],
        velocitySpreadMps: 0.75 * crownSpeed,
        maxLifeS: Math.max(0.14, (2.2 * crownSpeed) / Math.max(1, lengthOf(...parent.gravityMps2))),
        lifeJitter: 0.25,
      },
      body: {
        ...parent.parts.body,
        diameterRangeM: [0.35 * minD, 0.55 * maxD],
        terminalSpeedMps: Math.max(1.2, 0.45 * parent.parts.body.terminalSpeedMps),
      },
      termination: {
        ...parent.parts.termination,
        makesSplash: false,
      },
    },
  };
}

export function resuspendedSourceOf(
  parent: ParticleSourceRecord,
  settled: SettledMatterReading,
): ParticleSourceRecord | null {
  if (settled.massKgPerM2 <= 1e-5) return null;
  const windSpeed = lengthOf(parent.wind.referenceWindMps[0], parent.wind.referenceWindMps[1]);
  const windFriction = 0.4 * windSpeed / log(10 / Math.max(0.001, parent.wind.roughnessLengthM || 0.02));
  const threshold = parent.parts.body.resuspensionThresholdMps;
  if (windFriction <= threshold) return null;

  const gravMag = Math.max(0.1, lengthOf(...parent.gravityMps2));
  const areaM2 = Math.max(0.25, 4 * parent.parts.emission.halfExtentM[0] * parent.parts.emission.halfExtentM[1]);
  const fetchM = Math.max(1, 2 * parent.parts.emission.halfExtentM[0]);
  // source: Bagnold 1941 horizontal saltation flux converted to vertical entrainment rate over cell area
  const fluxKgPerS = (parent.fluidDensityKgM3 / gravMag) * windFriction * (windFriction * windFriction - threshold * threshold) * fetchM;
  const supplyShare = Math.min(1, settled.massKgPerM2 / 0.25);
  const grainMass = Math.max(1e-12, meanParticleMassKg(parent));
  const entrainedRate = Math.min(25000, Math.max(1, (fluxKgPerS / grainMass) * 0.15 * areaM2 / (fetchM * fetchM)));
  const surfaceZ = parent.surface.groundHeightAtOriginM + settled.thicknessM;

  return {
    ...parent,
    address: `${parent.address}/drifting`,
    seed: byName(parent.seed, 'part', 'drifting'),
    designId: `${parent.designId}-drifting`,
    peakRatePerS: entrainedRate,
    activeRateShare: supplyShare,
    originM: [parent.originM[0], parent.originM[1], surfaceZ + 0.08],
    parts: {
      ...parent.parts,
      emission: {
        ...parent.parts.emission,
        halfExtentM: [parent.parts.emission.halfExtentM[0], parent.parts.emission.halfExtentM[1], 0.06],
        initialVelocityMps: [0.35 * parent.wind.referenceWindMps[0], 0.35 * parent.wind.referenceWindMps[1], 0.75 * windFriction],
        velocitySpreadMps: 0.9 * windFriction,
        maxLifeS: 1.8,
        lifeJitter: 0.3,
      },
      termination: {
        ...parent.parts.termination,
        makesSplash: false,
      },
    },
  };
}
