import type { Fault, Result } from '../../../../../src/core/result';
import type { ParticleWindField, ParticleSurfacePatch, ParticleSourceRecord } from '../../../../../src/makers/shared/particles/types';
import { findParticleDesign } from '../../../../../src/makers/shared/particles/designs';

export function good<T, E extends Fault>(result: Result<T, E>): T {
  if (!result.ok) throw new Error(result.error.kind);
  return result.value;
}

const CALM_WIND: ParticleWindField = {
  referenceWindMps: [2.4, -1.1, 0],
  gustAmplitudeMps: 0.75,
  roughnessLengthM: 0.02,
};

export const LEVEL_SURFACE: ParticleSurfacePatch = {
  groundHeightAtOriginM: 0,
  groundSlopeX: 0,
  groundSlopeY: 0,
  waterLevelM: null,
};

export function makeSource(
  designId: string,
  overrides: Partial<ParticleSourceRecord> = {},
): ParticleSourceRecord {
  const design = findParticleDesign(designId)!;
  return {
    address: `universe:1/body:earth/pcell:4,10,12,0/${design.id}`,
    seed: 918273,
    designId: design.id,
    epoch: 0n,
    durationS: null,
    peakRatePerS: design.parts.emission.baseRatePerS,
    activeRateShare: 1,
    originM: [0, 0, design.parts.termination.underwater ? -design.parts.emission.halfExtentM[2] - 2 : design.parts.emission.halfExtentM[2] + 2],
    fluidDensityKgM3: design.parts.body.defaultFluidDensityKgM3,
    gravityMps2: design.parts.forces.defaultGravityMps2,
    parts: design.parts,
    wind: CALM_WIND,
    surface: design.parts.termination.underwater
      ? { ...LEVEL_SURFACE, groundHeightAtOriginM: -15, waterLevelM: 0 }
      : LEVEL_SURFACE,
    ...overrides,
  };
}
