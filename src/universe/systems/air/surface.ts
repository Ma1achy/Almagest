import { atomicMassKg, avogadroPerMol } from '../../../core/physics/constants';
import type { Body } from '../record';

// source: space-works lower atmosphere model, 2.3 u H₂/He or 30 u N₂/O₂/CO₂.
export function surfaceGas(body: Body) {
  const molecularMassU = body.make === 'giant' || body.make === 'neptune' ? 2.3 : 30;
  return { temperatureK: Math.max(60, body.warmth), molarKg: molecularMassU * atomicMassKg * avogadroPerMol };
}
