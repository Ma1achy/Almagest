import { gasConstantJMolK } from '../../../core/physics/constants';
import { density as carbonDioxideDensity } from '../../../core/physics/matter/dense-co2';
import type { WatersWorld } from './face';

// source: Amagat's additive molar volumes at common pressure and temperature, with Peng–Robinson CO₂ and ideal volumes for the other components.
export function airDensityKgM3(world: WatersWorld, temperatureK: number): number {
  if (world.pressurePa === 0) return 0;
  const carbonDioxideShare = world.gases?.co2 ?? 0;
  const idealVolumeM3Mol = gasConstantJMolK * temperatureK / world.pressurePa;
  const carbonDioxideVolumeM3Mol = carbonDioxideShare > 0 ? 0.0440098 / carbonDioxideDensity(temperatureK, world.pressurePa) : 0;
  const volumeM3Mol = (1 - carbonDioxideShare) * idealVolumeM3Mol + carbonDioxideShare * carbonDioxideVolumeM3Mol;
  return world.airMolarMassKgMol / volumeM3Mol;
}
