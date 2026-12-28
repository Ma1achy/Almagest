import { luminosityW } from '../../../../core/physics/light/stellar';
import { solarLuminosityW } from '../../../../core/physics/constants';
import { emptyInventory, type Inventory } from '../../../../universe/elements';
import { SUN_K, SUN_M } from '../../../../universe/systems/record';
import { integrateHydrostaticGrid, shellMetricsOf } from '../../../../core/physics/dynamics/hydrostatic';
import type { InsideBodyInput, InsideProfile } from '../records';
import { coolingHeatBudget } from './cooling';

function whiteDwarfCoreInventory(massSun: number): Inventory {
  const inv = emptyInventory();
  if (massSun < 0.46) {
    inv.He = 0.985;
    inv.C = 0.005;
    inv.O = 0.008;
    inv.Fe = 0.002;
  } else if (massSun > 1.08) {
    inv.O = 0.58;
    inv.Ne = 0.32;
    inv.Mg = 0.08;
    inv.C = 0.02;
  } else {
    inv.C = 0.42;
    inv.O = 0.56;
    inv.Ne = 0.015;
    inv.Fe = 0.005;
  }
  return inv;
}

export function whiteDwarfInside(input: InsideBodyInput, massSun: number, coolingGyr: number): InsideProfile {
  // source: Nauenberg 1972 ApJ 175, 417 relativistic white-dwarf mass-radius relation (matching remnant.ts)
  const xRel = Math.min(0.98, (massSun / 1.454) ** (2 / 3));
  const wdRadiusSun = 0.01125 * Math.sqrt(Math.max(1e-4, 1 / xRel - xRel));
  const meanRadiusM = input.radiusM ?? wdRadiusSun * SUN_M;
  // source: Mestel 1952 MNRAS 112, 583 white dwarf cooling luminosity
  const wdLumSun = (0.0088 * (massSun ** (5 / 7)) / coolingGyr) ** 1.4;
  const surfK = input.starTemperatureK && input.starTemperatureK > 0
    ? input.starTemperatureK
    : Math.min(1e5, SUN_K * ((wdLumSun / (wdRadiusSun * wdRadiusSun)) ** 0.25));
  const lumW = luminosityW(meanRadiusM, surfK);

  const { grid, shape } = integrateHydrostaticGrid({
    massKg: input.massKg,
    meanRadiusM,
    spinPeriodS: input.spinPeriodS,
    surfacePressurePa: 1e6,
    yieldStrengthPa: 0,
    relaxationIterations: 3,
    sampleAt(u) {
      // source: Chandrasekhar 1939 n=1.5 non-relativistic electron-degenerate polytrope profile
      const profile = Math.max(1e-5, 1 - u * u);
      return {
        zeroPressureDensityKgM3: 2.5e9 * (profile ** 1.5),
        bulkModulusPa: 0,
        polytropicExponent: 1,
        zoneIndex: u < 0.985 ? 0 : 1,
      };
    },
  });

  const coElements = whiteDwarfCoreInventory(massSun);
  const envElements = emptyInventory();
  envElements.H = 0.75;
  envElements.He = 0.25;
  const rDeg = 0.985 * meanRadiusM;
  // source: Mestel 1952 isothermal degenerate core temperature T_c ~ 1.5e7 K * (L / L_sun)^(2/7)
  const coreK = Math.max(surfK * 2, 7e7 * ((lumW / solarLuminosityW) ** (2 / 7)));
  // source: Van Horn 1968 ApJ 151, 227 Coulomb crystallization parameter Gamma > 175 in cool old white dwarfs
  const crystallized = coreK < 3.2e6 * ((massSun / 0.6) ** 0.6);
  const { massBetween, rhoBetween } = shellMetricsOf(grid, meanRadiusM, input.massKg);

  for (let i = 0; i < grid.count; i++) {
    const u = i / (grid.count - 1);
    grid.warmthK[i] = u < 0.985 ? coreK : coreK - (coreK - surfK) * ((u - 0.985) / 0.015);
    grid.zoneIndex[i] = u < 0.985 ? 0 : 1;
  }

  return {
    id: input.id,
    seed: input.seed,
    faceSeed: input.faceSeed ?? input.seed,
    kept: input.kept,
    bodyClass: 'white-dwarf',
    massKg: input.massKg,
    ageGyr: input.ageGyr,
    spinPeriodS: input.spinPeriodS,
    surfaceWarmthK: surfK,
    surfacePressurePa: 1e6,
    shape,
    heat: coolingHeatBudget(lumW, meanRadiusM),
    dynamo: {
      active: true,
      ancientActive: true,
      shellKind: 'degenerate-fossil',
      innerRadiusM: 0,
      outerRadiusM: rDeg,
      meanDensityKgM3: rhoBetween(0, rDeg),
      convectivePowerW: 0,
      convectiveVelocityMs: 0,
      rossbyNumber: 0,
    },
    zones: [
      {
        name: crystallized ? 'Crystallized carbon-oxygen core' : 'Degenerate carbon-oxygen core',
        innerRadiusM: 0,
        outerRadiusM: rDeg,
        massShare: massBetween(0, rDeg),
        matter: 'carbon-oxygen-degenerate',
        phase: crystallized ? 'solid' : 'degenerate',
        convection: 'conductive',
        burning: 'none',
        meanDensityKgM3: rhoBetween(0, rDeg),
        electricalConductivitySm: 1e11,
        elements: coElements,
      },
      {
        name: 'Hydrogen-helium skin',
        innerRadiusM: rDeg,
        outerRadiusM: meanRadiusM,
        massShare: massBetween(rDeg, meanRadiusM),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: surfK < 14000 ? 'convective' : 'radiative',
        burning: 'none',
        meanDensityKgM3: rhoBetween(rDeg, meanRadiusM),
        electricalConductivitySm: 1e5,
        elements: envElements,
      },
    ],
    grid,
  };
}
