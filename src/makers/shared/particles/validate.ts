import { failed, succeeded, type Result } from '../../../core/result';
import { type ParticleFault } from './faults';
import type { ParticleDesign, ParticleParts, ParticleSourceRecord } from './types';

export const MAX_PARTICLE_GRID_STEPS = 16;

function validateParts(address: string, parts: ParticleParts, fluidDensityKgM3: number): Result<ParticleParts, ParticleFault> {
  const { emission, body, forces } = parts;
  if (!(Number.isFinite(emission.maxLifeS) && emission.maxLifeS > 0 && Number.isFinite(emission.lifeJitter) && emission.lifeJitter >= 0 && emission.lifeJitter <= 0.8)) {
    return failed({ kind: 'invalid-life', address, maxLifeS: emission.maxLifeS, lifeJitter: emission.lifeJitter });
  }
  const [minD, maxD] = body.diameterRangeM;
  if (!(Number.isFinite(minD) && Number.isFinite(maxD) && minD > 0 && maxD >= minD)) {
    return failed({ kind: 'invalid-size', address, diameterRangeM: body.diameterRangeM });
  }
  if (!(Number.isFinite(body.particleDensityKgM3) && body.particleDensityKgM3 > 0 && Number.isFinite(fluidDensityKgM3) && fluidDensityKgM3 >= 0)) {
    return failed({ kind: 'invalid-density', address, particleDensityKgM3: body.particleDensityKgM3, fluidDensityKgM3 });
  }
  if (!Number.isInteger(forces.gridSteps) || forces.gridSteps < 0 || forces.gridSteps > MAX_PARTICLE_GRID_STEPS) {
    return failed({ kind: 'invalid-step-count', address, gridSteps: forces.gridSteps, maxGridSteps: MAX_PARTICLE_GRID_STEPS });
  }
  return succeeded(parts);
}

export function validateParticleDesign(design: ParticleDesign): Result<ParticleDesign, ParticleFault> {
  const partsCheck = validateParts(`design:${design.id}`, design.parts, design.parts.body.defaultFluidDensityKgM3);
  if (!partsCheck.ok) return partsCheck;
  if (!(Number.isFinite(design.parts.emission.baseRatePerS) && design.parts.emission.baseRatePerS > 0)) {
    return failed({ kind: 'invalid-rate', address: `design:${design.id}`, ratePerS: design.parts.emission.baseRatePerS });
  }
  return succeeded(design);
}

export function validateParticleSource(source: ParticleSourceRecord): Result<ParticleSourceRecord, ParticleFault> {
  if (!(Number.isFinite(source.peakRatePerS) && source.peakRatePerS > 0 && Number.isFinite(source.activeRateShare) && source.activeRateShare >= 0 && source.activeRateShare <= 1)) {
    return failed({ kind: 'invalid-rate', address: source.address, ratePerS: source.peakRatePerS });
  }
  const partsCheck = validateParts(source.address, source.parts, source.fluidDensityKgM3);
  if (!partsCheck.ok) return partsCheck;
  return succeeded(source);
}
