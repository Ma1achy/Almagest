import type { Moment } from '../../../universe/time/clock';
import { unhandled } from '../../../core/result';

export type ParticleFault =
  | { readonly kind: 'invalid-rate'; readonly address: string; readonly ratePerS: number }
  | { readonly kind: 'invalid-life'; readonly address: string; readonly maxLifeS: number; readonly lifeJitter: number }
  | { readonly kind: 'invalid-density'; readonly address: string; readonly particleDensityKgM3: number; readonly fluidDensityKgM3: number }
  | { readonly kind: 'invalid-size'; readonly address: string; readonly diameterRangeM: readonly [number, number] }
  | { readonly kind: 'invalid-step-count'; readonly address: string; readonly gridSteps: number; readonly maxGridSteps: number }
  | { readonly kind: 'moment-out-of-range'; readonly address: string; readonly moment: Moment }
  | { readonly kind: 'unknown-design'; readonly designId: string }
  | { readonly kind: 'unmet-causes'; readonly designId: string; readonly reasons: readonly string[] }
  | { readonly kind: 'blend-incompatible'; readonly firstId: string; readonly secondId: string; readonly reason: string }
  | { readonly kind: 'too-many-sources'; readonly sources: number; readonly maxSlots: number };

export function describeParticleFault(fault: ParticleFault): string {
  switch (fault.kind) {
    case 'invalid-rate':
      return `${fault.address}: ratePerS must be finite and positive (${fault.ratePerS})`;
    case 'invalid-life':
      return `${fault.address}: maxLifeS (${fault.maxLifeS}) and lifeJitter (${fault.lifeJitter}) are out of range`;
    case 'invalid-density':
      return `${fault.address}: invalid densities particle=${fault.particleDensityKgM3} fluid=${fault.fluidDensityKgM3} kg/m^3`;
    case 'invalid-size':
      return `${fault.address}: invalid diameter range [${fault.diameterRangeM[0]}, ${fault.diameterRangeM[1]}] m`;
    case 'invalid-step-count':
      return `${fault.address}: gridSteps ${fault.gridSteps} outside 0..${fault.maxGridSteps}`;
    case 'moment-out-of-range':
      return `${fault.address}: ${fault.moment} lies outside the clock's 96 bits`;
    case 'unknown-design':
      return `unknown particle design '${fault.designId}'`;
    case 'unmet-causes':
      return `causes not met for '${fault.designId}': ${fault.reasons.join('; ')}`;
    case 'blend-incompatible':
      return `cannot blend '${fault.firstId}' and '${fault.secondId}': ${fault.reason}`;
    case 'too-many-sources':
      return `${fault.sources} sources, more than the ${fault.maxSlots} particles a picture may ask for`;
    default:
      return unhandled(fault);
  }
}
