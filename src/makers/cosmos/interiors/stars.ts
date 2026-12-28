import { protonKg, solarLuminosityW } from '../../../core/physics/constants';
import { SUN_KG } from '../../../universe/systems/record';
import type { DynamoRegion, HeatBudget, InsideBodyInput, InsideProfile } from './records';
import { BOLTZMANN } from './stars/cooling';
import { stellarStructure } from './stars/structure';
import { stellarZones } from './stars/zones';
import { blackHoleInside } from './stars/black-hole';
import { neutronStarInside } from './stars/neutron';
import { whiteDwarfInside } from './stars/white-dwarf';

const PROTON_KG = protonKg;

function solveRemnantInside(input: InsideBodyInput): InsideProfile {
  const rem = input.remnant!;
  const coolingGyr = Math.max(1e-7, rem.coolingAgeGyr);
  const massSun = input.massKg / SUN_KG;

  if (rem.kind === 'black hole') return blackHoleInside(input);
  if (rem.kind === 'neutron star') return neutronStarInside(input, coolingGyr);
  return whiteDwarfInside(input, massSun, coolingGyr);
}

export function solveStarInside(input: InsideBodyInput): InsideProfile {
  if (input.remnant) return solveRemnantInside(input);

  const structure = stellarStructure(input);
  const {
    meanRadiusM, teffK, lumW, photospherePa, isEvolvedGiant, bodyClass,
    upperMainSequence, grid, shape, rhoBetween
  } = structure;

  const shells = stellarZones(input, structure);
  const { zones, dynamoInnerM, dynamoOuterM, coreBurnEndM, shellBurnRangeM } = shells;

  // source: ideal ionized plasma equation of state T = P * mu * m_p / (rho * k_B), mean molecular weight mu ~ 0.61
  const meanMolecularWeight = 0.61;
  let unscaledNuclearW = 0;
  const rawEps = new Float64Array(grid.count);

  for (let i = 0; i < grid.count; i++) {
    const r = grid.radiusM[i]!;
    let zIdx = zones.findIndex(z => r >= z.innerRadiusM && r <= z.outerRadiusM + 1e-3);
    if (zIdx < 0) zIdx = zones.length - 1;
    grid.zoneIndex[i] = Math.max(0, zIdx);

    const idealT = (grid.pressurePa[i]! * meanMolecularWeight * PROTON_KG) / (Math.max(1e-8, grid.densityKgM3[i]!) * BOLTZMANN);
    grid.warmthK[i] = Math.max(teffK, idealT);

    const zone = zones[zIdx]!;
    if (zone.convection === 'convective') {
      // source: Böhm-Vitense 1958 Z. Astrophys. 46, 108 mixing-length convective velocity v_c ~ (F / rho)^(1/3)
      const localFlux = lumW / (4 * Math.PI * Math.max(0.05 * meanRadiusM, r) ** 2);
      grid.flowMs[i] = Math.min(1.5e4, 0.45 * Math.cbrt(localFlux / Math.max(1e-5, grid.densityKgM3[i]!)));
    } else {
      grid.flowMs[i] = 0;
    }

    if (coreBurnEndM > 0 && r <= coreBurnEndM) {
      const q = r / coreBurnEndM;
      rawEps[i] = Math.exp(-3.5 * q * q);
    }
    if (shellBurnRangeM && r >= shellBurnRangeM[0] && r <= shellBurnRangeM[1]) {
      const mid = 0.5 * (shellBurnRangeM[0] + shellBurnRangeM[1]);
      const half = Math.max(1, 0.5 * (shellBurnRangeM[1] - shellBurnRangeM[0]));
      const q = (r - mid) / half;
      rawEps[i] = rawEps[i]! + 2.5 * Math.exp(-3 * q * q);
    }
  }
  grid.warmthK[grid.count - 1] = teffK;

  for (let i = 0; i < grid.count - 1; i++) {
    const dm = grid.enclosedMassKg[i + 1]! - grid.enclosedMassKg[i]!;
    unscaledNuclearW += dm * 0.5 * (rawEps[i]! + rawEps[i + 1]!);
  }
  const epsScale = unscaledNuclearW > 0 ? lumW / unscaledNuclearW : 0;
  for (let i = 0; i < grid.count; i++) {
    grid.nuclearPowerWKg[i] = rawEps[i]! * epsScale;
  }

  const hasOuterDynamo = !upperMainSequence && dynamoOuterM > dynamoInnerM;
  const dynamoRho = dynamoOuterM > dynamoInnerM ? rhoBetween(dynamoInnerM, dynamoOuterM) : 100;
  const convVel = hasOuterDynamo
    ? 0.45 * Math.cbrt((lumW / (4 * Math.PI * meanRadiusM * meanRadiusM)) / Math.max(1e-4, dynamoRho))
    : 0;
  // source: Reiners et al. 2022 A&A 662, A41 convective turnover time tau_c = 12.3 d / sqrt(L/L_sun) on dwarfs, ~60 d on giants
  const lumSun = lumW / solarLuminosityW;
  const turnoverS = (isEvolvedGiant ? 60 : 12.3 / Math.sqrt(Math.max(1e-5, lumSun))) * 86400;
  const rossbyNumber = Math.abs(input.spinPeriodS) / Math.max(1, turnoverS);

  const heat: HeatBudget = {
    radiogenicW: 0,
    primordialCoolingW: 0,
    tidalW: 0,
    nuclearW: lumW,
    coreOutflowW: lumW,
    coreAdiabaticW: 0,
    coreBuoyancyFluxWm2: hasOuterDynamo ? lumW / (4 * Math.PI * meanRadiusM * meanRadiusM) : 0,
    surfaceOutflowW: lumW,
    surfaceFluxWm2: lumW / (4 * Math.PI * meanRadiusM * meanRadiusM),
    tectonicRegime: 'none',
    plateSpeedMmYr: 0,
    volcanicFluxKm3Yr: 0,
  };

  const dynamo: DynamoRegion = {
    active: hasOuterDynamo,
    ancientActive: true,
    shellKind: hasOuterDynamo ? 'stellar-convection' : upperMainSequence ? 'degenerate-fossil' : 'none',
    innerRadiusM: dynamoInnerM,
    outerRadiusM: dynamoOuterM,
    meanDensityKgM3: dynamoRho,
    convectivePowerW: hasOuterDynamo ? lumW : 0,
    convectiveVelocityMs: convVel,
    rossbyNumber,
  };

  return {
    id: input.id,
    seed: input.seed,
    faceSeed: input.faceSeed ?? input.seed,
    kept: input.kept,
    bodyClass,
    massKg: input.massKg,
    ageGyr: input.ageGyr,
    spinPeriodS: input.spinPeriodS,
    surfaceWarmthK: teffK,
    surfacePressurePa: photospherePa,
    shape,
    heat,
    dynamo,
    zones,
    grid,
  };
}
