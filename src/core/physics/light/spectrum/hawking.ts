import { gravityM3KgS2, lightSpeedMS, planckJs } from '../../constants.ts';

// source: Page 1976, Phys. Rev. D 13, 198, Table I. Dimensionless photon and graviton powers at infinity, each summed over helicities.
const PHOTON_POWER = 3.3638e-5;
const GRAVITON_POWER = 3.836e-6;

export function coldSchwarzschildPowerW(massKg: number): number {
  return (PHOTON_POWER + GRAVITON_POWER) * planckJs / (2 * Math.PI)
    * lightSpeedMS ** 6 / (gravityM3KgS2 * massKg) ** 2;
}
