import { byName } from '../../../core/random/chain';
import { succeeded } from '../../../core/result';
import { PARTICLE_DESIGNS } from '../../../makers/shared/particles/designs';
import type { ParticleSpot } from '../../../makers/shared/particles/gives';
import type { ParticleSourceRecord } from '../../../makers/shared/particles/types';
import { validateParticleSource } from '../../../makers/shared/particles/validate';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { steps, type Moment } from '../../../universe/time/clock';
import type { WindField } from '../../../makers/shared/motion/wind';
import { atPlace } from '../../run/fields/addressed';
import type { CoupledConvoyState } from './coupled';
import type { PieceContactEvent } from './pieces';
import type { MotionPose } from './pose';
import type { WaterSurfaceState } from './water';

export interface MotionBirthContext {
  readonly address: string;
  readonly seed: number;
  readonly gravityMps2: number;
  readonly fluidDensityKgM3: number;
  readonly wind: WindField;
  readonly groundHeightAtOriginM?: number;
  readonly waterLevelM?: number | null;
}

function particleWindFrom(wind: WindField) {
  return {
    referenceWindMps: wind.meanMps,
    gustAmplitudeMps: wind.roughness * wind.speedMps,
    roughnessLengthM: Math.max(0.01, wind.roughness * 0.2),
  };
}

function buildSource(
  ctx: MotionBirthContext,
  designId: string,
  suffix: string,
  originM: readonly [number, number, number],
  epoch: Moment,
  durationS: number | null,
  rateScale: number,
  initialVelocityMps?: readonly [number, number, number],
  halfExtentM?: readonly [number, number, number],
): ParticleSourceRecord | undefined {
  const design = PARTICLE_DESIGNS[designId];
  if (!design || !(rateScale > 0)) return undefined;
  const address = `${ctx.address}/${suffix}`;
  const source: ParticleSourceRecord = {
    address,
    seed: byName(ctx.seed, 'part', address),
    designId: design.id,
    epoch,
    durationS,
    peakRatePerS: Math.max(1, design.parts.emission.baseRatePerS * rateScale),
    activeRateShare: Math.min(1, rateScale),
    originM,
    fluidDensityKgM3: ctx.fluidDensityKgM3,
    gravityMps2: [0, 0, -Math.max(0.05, ctx.gravityMps2)],
    parts: {
      ...design.parts,
      emission: {
        ...design.parts.emission,
        ...(initialVelocityMps ? { initialVelocityMps } : {}),
        ...(halfExtentM ? { halfExtentM } : {}),
      },
    },
    wind: particleWindFrom(ctx.wind),
    surface: {
      groundHeightAtOriginM: ctx.groundHeightAtOriginM ?? originM[2],
      groundSlopeX: 0,
      groundSlopeY: 0,
      waterLevelM: ctx.waterLevelM ?? null,
    },
  };
  return validateParticleSource(source).ok ? source : undefined;
}

export function rockFallParticleSources(
  ctx: MotionBirthContext,
  events: readonly PieceContactEvent[],
): readonly ParticleSourceRecord[] {
  const sources: ParticleSourceRecord[] = [];
  for (let i = 0; i < events.length; i++) {
    const ev = events[i]!;
    const speedScale = Math.min(1, ev.impactSpeedMps / 12);
    const radiusScale = Math.max(0.15, Math.min(1.5, ev.radiusM * 2));
    const speed = Math.max(1.5, 0.45 * ev.impactSpeedMps);
    const made = buildSource(
      ctx,
      'ejecta',
      `rock-strike-${i}`,
      ev.positionM,
      ev.moment,
      0.35,
      Math.max(0.05, 0.22 * speedScale * radiusScale),
      [ev.normal[0] * speed, ev.normal[1] * speed, Math.max(1.5, ev.normal[2] * speed)],
      [Math.max(0.15, ev.radiusM * 1.4), Math.max(0.15, ev.radiusM * 1.4), Math.max(0.1, ev.radiusM)],
    );
    if (made) sources.push(made);
  }
  return sources;
}

export function footfallParticleSources(
  ctx: MotionBirthContext,
  pose: MotionPose,
  moment: Moment,
  wetGround = false,
): readonly ParticleSourceRecord[] {
  if (pose.gait.speedMps < 0.8) return [];
  const sources: ParticleSourceRecord[] = [];
  const designId = wetGround ? 'spray' : 'blowing-sand';
  const speedShare = Math.min(1, pose.gait.speedMps / 10);
  for (const foot of pose.feet) {
    if (!foot.down || foot.phaseInState > 0.25) continue;
    const made = buildSource(
      ctx,
      designId,
      `foot-${foot.chainId}-${foot.stepNumber}`,
      foot.solvedWorldPosM,
      moment - steps(0.14),
      0.42,
      Math.max(0.12, 0.35 * speedShare),
      [0, 0, 1.2 + 1.8 * speedShare],
      [0.25, 0.25, 0.08],
    );
    if (made) sources.push(made);
  }
  return sources;
}

export function waveSprayParticleSources(
  ctx: MotionBirthContext,
  water: WaterSurfaceState,
  moment: Moment,
  maxSources = 6,
): readonly ParticleSourceRecord[] {
  const crests: { idx: number; share: number }[] = [];
  for (let i = 0; i < water.breaking.length; i++) {
    const share = water.breaking[i]!;
    if (share > 0.15) crests.push({ idx: i, share });
  }
  crests.sort((a, b) => b.share - a.share);
  const sources: ParticleSourceRecord[] = [];
  for (let k = 0; k < Math.min(maxSources, crests.length); k++) {
    const { idx, share } = crests[k]!;
    const pos: [number, number, number] = [water.positionsM[3 * idx]!, water.positionsM[3 * idx + 1]!, water.positionsM[3 * idx + 2]!];
    const vel: [number, number, number] = [
      water.velocitiesMps[3 * idx]! + ctx.wind.meanMps[0] * 0.4,
      water.velocitiesMps[3 * idx + 1]! + ctx.wind.meanMps[1] * 0.4,
      Math.max(1.2, Math.abs(water.velocitiesMps[3 * idx + 2]!) + 1.5 * share),
    ];
    const made = buildSource(
      ctx,
      'spray',
      `crest-${k}`,
      pos,
      moment - steps(1.5),
      null,
      Math.max(0.06, 0.2 * share),
      vel,
      [0.8, 0.8, 0.2],
    );
    if (made) sources.push(made);
  }
  return sources;
}

export function coupledExhaustParticleSources(
  ctx: MotionBirthContext,
  convoy: CoupledConvoyState,
): readonly ParticleSourceRecord[] {
  const lead = convoy.units[0];
  if (!lead) return [];
  const stackPos: [number, number, number] = [
    lead.pose.rootPosM[0],
    lead.pose.rootPosM[1],
    lead.pose.rootPosM[2] + 1.4,
  ];
  const sources: ParticleSourceRecord[] = [];
  const plume = buildSource(
    ctx,
    'ash',
    `${convoy.id}-plume`,
    stackPos,
    convoy.moment - steps(6),
    null,
    0.18,
    [ctx.wind.meanMps[0] * 0.3, ctx.wind.meanMps[1] * 0.3, 4.2],
    [0.3, 0.3, 0.2],
  );
  if (plume) sources.push(plume);
  const sparks = buildSource(
    ctx,
    'sparks',
    `${convoy.id}-sparks`,
    lead.frontContactM,
    convoy.moment - steps(1),
    null,
    0.1,
    [0, 0, 1.4],
    [0.2, 0.2, 0.08],
  );
  if (sparks) sources.push(sparks);
  return sources;
}

export async function worldParticleSources(
  take: Take,
  asked: PlaceAsked,
  spot: ParticleSpot,
  radiusM: number,
): Promise<Answer<readonly ParticleSourceRecord[]>> {
  const particles = await atPlace(take, 'particles', asked);
  if (!particles.ok) return particles;
  if (particles.value.at) {
    const reading = particles.value.at(spot, radiusM);
    return reading.ok ? succeeded(reading.value.sources) : reading;
  }
  return particles.value.sources(spot, radiusM);
}
