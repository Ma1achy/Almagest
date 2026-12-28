import { luminosityW } from '../../../../core/physics/light/stellar';
import { emptyInventory, type Inventory } from '../../../../universe/elements';
import { crustHeat } from '../../../../universe/systems/stars/compact';
import { integrateHydrostaticGrid, shellMetricsOf } from '../../../../core/physics/dynamics/hydrostatic';
import type { InsideBodyInput, InsideProfile, ShellZone } from '../records';
import { coolingHeatBudget } from './cooling';

function neutronCrustInventory(): Inventory {
  const inv = emptyInventory();
  inv.Fe = 0.82;
  inv.Ni = 0.12;
  inv.Si = 0.03;
  inv.rest = 0.03;
  return inv;
}

export function neutronStarInside(input: InsideBodyInput, coolingGyr: number): InsideProfile {
  const meanRadiusM = input.radiusM ?? 12000;
  const surfK = input.starTemperatureK && input.starTemperatureK > 0 ? input.starTemperatureK : crustHeat(coolingGyr * 1e9);
  const { grid, shape } = integrateHydrostaticGrid({
    massKg: input.massKg,
    meanRadiusM,
    spinPeriodS: input.spinPeriodS,
    surfacePressurePa: 1e14,
    yieldStrengthPa: 0,
    relaxationIterations: 3,
    sampleAt(u) {
      // source: Haensel, Potekhin & Yakovlev 2007 Neutron Stars 1: stiff n~0.8 nuclear core + Fe/pasta crust above 0.90 R
      const profile = Math.max(1e-4, 1 - 0.88 * u * u);
      return {
        zeroPressureDensityKgM3: 6.5e17 * (profile ** 1.1),
        bulkModulusPa: 0,
        polytropicExponent: 1,
        zoneIndex: u < 0.88 ? 0 : u < 0.93 ? 1 : 2,
      };
    },
  });
  const rCore = 0.88 * meanRadiusM;
  const rPasta = 0.93 * meanRadiusM;
  const nsElements = neutronCrustInventory();
  const lumW = luminosityW(meanRadiusM, surfK);
  const coreTempK = Math.max(surfK * 12, 1.2e8 * ((1e-3 / coolingGyr) ** 0.18));
  const { massBetween, rhoBetween } = shellMetricsOf(grid, meanRadiusM, input.massKg);

  const zones: ShellZone[] = [
    {
      name: 'Neutron superfluid core',
      innerRadiusM: 0,
      outerRadiusM: rCore,
      massShare: massBetween(0, rCore),
      matter: 'neutron-superfluid',
      phase: 'superfluid',
      convection: 'conductive',
      burning: 'none',
      meanDensityKgM3: rhoBetween(0, rCore),
      electricalConductivitySm: 1e23,
      elements: nsElements,
    },
    {
      name: 'Nuclear pasta mantle',
      innerRadiusM: rCore,
      outerRadiusM: rPasta,
      massShare: massBetween(rCore, rPasta),
      matter: 'nuclear-pasta',
      phase: 'degenerate',
      convection: 'conductive',
      burning: 'none',
      meanDensityKgM3: rhoBetween(rCore, rPasta),
      electricalConductivitySm: 1e20,
      elements: nsElements,
    },
    {
      name: 'Crystalline iron crust',
      innerRadiusM: rPasta,
      outerRadiusM: meanRadiusM,
      massShare: massBetween(rPasta, meanRadiusM),
      matter: 'neutron-crust',
      phase: 'solid',
      convection: 'conductive',
      burning: 'none',
      meanDensityKgM3: rhoBetween(rPasta, meanRadiusM),
      electricalConductivitySm: 1e18,
      elements: nsElements,
    },
  ];

  for (let i = 0; i < grid.count; i++) {
    const u = i / (grid.count - 1);
    grid.warmthK[i] = u < 0.94 ? coreTempK : coreTempK - (coreTempK - surfK) * ((u - 0.94) / 0.06);
    grid.zoneIndex[i] = u < 0.88 ? 0 : u < 0.93 ? 1 : 2;
  }

  return {
    id: input.id,
    seed: input.seed,
    faceSeed: input.faceSeed ?? input.seed,
    kept: input.kept,
    bodyClass: 'neutron-star',
    massKg: input.massKg,
    ageGyr: input.ageGyr,
    spinPeriodS: input.spinPeriodS,
    surfaceWarmthK: surfK,
    surfacePressurePa: 1e14,
    shape,
    heat: coolingHeatBudget(lumW, meanRadiusM),
    dynamo: {
      active: true,
      ancientActive: true,
      shellKind: 'neutron-crust',
      innerRadiusM: rCore,
      outerRadiusM: meanRadiusM,
      meanDensityKgM3: rhoBetween(rCore, meanRadiusM),
      convectivePowerW: 0,
      convectiveVelocityMs: 0,
      rossbyNumber: 0,
    },
    zones,
    grid,
  };
}
