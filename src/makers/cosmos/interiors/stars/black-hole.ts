import { luminosityW } from '../../../../core/physics/light/stellar';
import { lightSpeedMS } from '../../../../core/physics/constants';
import { emptyInventory } from '../../../../universe/elements';
import { gravityM3KgS2 as G } from '../../../../core/physics/orbits/period';
import type { InsideBodyInput, InsideProfile } from '../records';
import { BOLTZMANN } from './cooling';

const LIGHT_C = lightSpeedMS;
const HBAR = 1.054571817e-34;

export function blackHoleInside(input: InsideBodyInput): InsideProfile {
  // source: Schwarzschild 1916 horizon radius R_s = 2*G*M/c^2; Hawking 1975 Nature 248, 30 T_H = hbar*c^3/(8*pi*G*M*k_B)
  const horizonM = (2 * G * input.massKg) / (LIGHT_C * LIGHT_C);
  const hawkingK = (HBAR * (LIGHT_C ** 3)) / (8 * Math.PI * G * input.massKg * BOLTZMANN);
  const surfaceKappa = (LIGHT_C ** 4) / (4 * G * input.massKg);
  const count = 17;
  const radiusM = Float64Array.from({ length: count }, (_, i) => (horizonM * i) / (count - 1));
  const meanRho = input.massKg / ((4 * Math.PI / 3) * (horizonM ** 3));
  const densityKgM3 = new Float64Array(count).fill(meanRho);
  const enclosedMassKg = Float64Array.from({ length: count }, (_, i) => input.massKg * ((i / (count - 1)) ** 3));
  const gravityMs2 = Float64Array.from({ length: count }, (_, i) => (surfaceKappa * i) / (count - 1));
  const pressurePa = new Float64Array(count).fill(0);
  const warmthK = new Float64Array(count).fill(hawkingK);
  const flowMs = new Float64Array(count).fill(0);
  const nuclearPowerWKg = new Float64Array(count).fill(0);
  const zoneIndex = new Uint8Array(count).fill(0);
  const empty = emptyInventory();
  empty.rest = 1;
  const hawkingW = luminosityW(horizonM, hawkingK);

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
      rotationalParameterQ: 0,
    },
    heat: {
      radiogenicW: 0,
      primordialCoolingW: hawkingW,
      tidalW: 0,
      nuclearW: 0,
      coreOutflowW: 0,
      coreAdiabaticW: 0,
      coreBuoyancyFluxWm2: 0,
      surfaceOutflowW: hawkingW,
      surfaceFluxWm2: hawkingW / (4 * Math.PI * horizonM * horizonM),
      tectonicRegime: 'none',
      plateSpeedMmYr: 0,
      volcanicFluxKm3Yr: 0,
    },
    dynamo: {
      active: false,
      ancientActive: false,
      shellKind: 'none',
      innerRadiusM: 0,
      outerRadiusM: 0,
      meanDensityKgM3: meanRho,
      convectivePowerW: 0,
      convectiveVelocityMs: 0,
      rossbyNumber: 0,
    },
    zones: [{
      name: 'Event horizon interior',
      innerRadiusM: 0,
      outerRadiusM: horizonM,
      massShare: 1,
      matter: 'vacuum-horizon',
      phase: 'vacuum',
      convection: 'stagnant',
      burning: 'none',
      meanDensityKgM3: meanRho,
      electricalConductivitySm: 0,
      elements: empty,
    }],
    grid: {
      count,
      radiusM,
      densityKgM3,
      enclosedMassKg,
      gravityMs2,
      pressurePa,
      warmthK,
      flowMs,
      nuclearPowerWKg,
      zoneIndex,
    },
  };
}
