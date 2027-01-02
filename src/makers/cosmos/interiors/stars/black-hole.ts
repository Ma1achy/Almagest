import { coldSchwarzschildPowerW } from '../../../../core/physics/light/spectrum/hawking';
import { lightSpeedMS, planckJs } from '../../../../core/physics/constants';
import { emptyInventory } from '../../../../universe/elements';
import { gravityM3KgS2 as G } from '../../../../core/physics/orbits/period';
import type { InsideBodyInput, InsideProfile } from '../records';
import { BOLTZMANN, coolingHeatBudget } from './cooling';

const LIGHT_C = lightSpeedMS;
const HBAR = planckJs / (2 * Math.PI);

export function blackHoleInside(input: InsideBodyInput): InsideProfile {
  // source: Schwarzschild 1916 horizon radius R_s = 2*G*M/c^2; Hawking 1975 Nature 248, 30 T_H = hbar*c^3/(8*pi*G*M*k_B)
  const horizonM = (2 * G * input.massKg) / (LIGHT_C * LIGHT_C);
  const hawkingK = (HBAR * (LIGHT_C ** 3)) / (8 * Math.PI * G * input.massKg * BOLTZMANN);
  const none = new Float64Array(0);
  const empty = emptyInventory();
  const hawkingW = coldSchwarzschildPowerW(input.massKg);

  return {
    id: input.id,
    seed: input.seed,
    faceSeed: input.faceSeed ?? input.seed,
    kept: input.kept,
    bodyClass: 'black-hole',
    massKg: input.massKg,
    ageGyr: input.ageGyr,
    spinPeriodS: input.spinPeriodS,
    surfaceWarmthK: hawkingK,
    surfacePressurePa: 0,
    shape: {
      meanRadiusM: horizonM,
      equatorialRadiusM: horizonM,
      polarRadiusM: horizonM,
      flattening: 0,
      momentOfInertiaFactor: 0.4,
      evenShare: 1,
      rotationalParameterQ: 0,
    },
    heat: coolingHeatBudget(hawkingW, horizonM, 0),
    dynamo: {
      active: false,
      ancientActive: false,
      shellKind: 'none',
      innerRadiusM: 0,
      outerRadiusM: 0,
      meanDensityKgM3: 0,
      convectivePowerW: 0,
      convectiveVelocityMs: 0,
      rossbyNumber: 0,
    },
    zones: [{
      name: 'Event horizon interior',
      innerRadiusM: 0,
      outerRadiusM: horizonM,
      massShare: 0,
      matter: 'vacuum-horizon',
      phase: 'vacuum',
      convection: 'stagnant',
      burning: 'none',
      meanDensityKgM3: 0,
      electricalConductivitySm: 0,
      elements: empty,
    }],
    grid: {
      count: 0,
      radiusM: none,
      densityKgM3: none,
      enclosedMassKg: none,
      gravityMs2: none,
      pressurePa: none,
      warmthK: none,
      flowMs: none,
      nuclearPowerWKg: none,
      zoneIndex: new Uint8Array(0),
    },
  };
}
