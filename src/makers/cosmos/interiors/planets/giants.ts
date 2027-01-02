import { gravityM3KgS2 as G } from '../../../../core/physics/orbits/period';
import type { DynamoRegion, HeatBudget, InsideBodyInput, InsideProfile } from '../records';
import { giantStructure } from './envelope';
import { giantZones } from './giant-zones';

// source: Guillot 2010 A&A 520, A27 radiative-convective boundary ~0.2 bar and diatomic H2/He kappa = 2/7
const KAPPA_DIATOMIC = 2 / 7;

// source: Guillot 2010 dry H2/He adiabat T = T_1bar * P_bar^(2/7) moderated by degenerate compression at Mbar pressures
export const giantAdiabatK = (oneBarK: number, bar: number) =>
  oneBarK * (bar ** KAPPA_DIATOMIC) / (1 + 0.032 * (Math.log10(Math.max(1, bar)) ** 1.7));

export function solveGiantInside(input: InsideBodyInput): InsideProfile {
  const envelope = giantStructure(input);
  const {
    meanRadiusM, bodyClass, topPressurePa, grid, shape, khCoolingW, radiogenicW,
    deuteriumW, tidalW, surfaceOutflowW, surfaceFluxWm2, coreR, iceTopR,
    metallicTopR, weatherDeckBottomR
  } = envelope;

  const shells = giantZones(input, envelope);
  const { meanRhoBetween, zones } = shells;

  const t1Bar = Math.max(35, input.surfaceWarmthK);
  const surfaceG = (G * input.massKg) / (meanRadiusM * meanRadiusM);
  const jetBaseMs = 110 * Math.min(2.5, Math.max(0.4, Math.sqrt(surfaceG / 10)));

  const hasMetallicDynamo = metallicTopR > iceTopR + 2e5;
  const hasIonicDynamo = !hasMetallicDynamo && iceTopR > coreR + 2e5;
  const dynamoInnerM = hasMetallicDynamo ? iceTopR : hasIonicDynamo ? Math.max(coreR, 0.52 * meanRadiusM) : 0;
  const dynamoOuterM = hasMetallicDynamo ? metallicTopR : hasIonicDynamo ? iceTopR : 0;
  const dynamoRho = dynamoOuterM > dynamoInnerM ? meanRhoBetween(dynamoInnerM, dynamoOuterM) : 1000;
  // source: Christensen, Holzwarth & Reiners 2009 Nature 457, 167 convective velocity u ~ (F / rho)^(1/3)
  const dynamoFlux = dynamoOuterM > 0 ? surfaceOutflowW / (4 * Math.PI * dynamoOuterM * dynamoOuterM) : 0;
  const convVelMs = dynamoFlux > 0 ? 0.35 * Math.cbrt(dynamoFlux / Math.max(50, dynamoRho)) : 0;
  const absSpinS = Math.max(600, Math.abs(input.spinPeriodS));
  const rossbyNumber = dynamoOuterM > dynamoInnerM
    ? (convVelMs * absSpinS) / (2 * Math.PI * (dynamoOuterM - dynamoInnerM))
    : 0;

  for (let i = 0; i < grid.count; i++) {
    const r = grid.radiusM[i]!;
    const pBar = Math.max(0.01, grid.pressurePa[i]! / 1e5);
    let zIdx = zones.findIndex(z => r >= z.innerRadiusM && r <= z.outerRadiusM + 1e-3);
    if (zIdx < 0) zIdx = zones.length - 1;
    grid.zoneIndex[i] = Math.max(0, zIdx);

    const adiabatK = giantAdiabatK(t1Bar, pBar);
    grid.warmthK[i] = r <= coreR ? adiabatK * (1.12 - 0.12 * (r / Math.max(1, coreR)) ** 2) : adiabatK;

    if (r >= weatherDeckBottomR) {
      // source: Kaspi et al. 2018 Nature 555, 223 deep zonal wind decay over ~30 bar
      grid.flowMs[i] = jetBaseMs * Math.exp(-Math.max(0, pBar - 1) / 30);
    } else if (r > coreR) {
      grid.flowMs[i] = convVelMs;
    } else {
      grid.flowMs[i] = 0;
    }
    if (deuteriumW > 0 && r <= Math.max(coreR, 0.35 * meanRadiusM)) {
      const centralM = Math.max(1, grid.enclosedMassKg[Math.max(1, Math.round(0.35 * (grid.count - 1)))]!);
      grid.nuclearPowerWKg[i] = deuteriumW / centralM;
    }
  }
  grid.warmthK[grid.count - 1] = t1Bar;

  const heat: HeatBudget = {
    radiogenicW,
    primordialCoolingW: khCoolingW,
    tidalW,
    nuclearW: deuteriumW,
    coreOutflowW: radiogenicW + 0.15 * khCoolingW,
    coreAdiabaticW: 0,
    coreBuoyancyFluxWm2: dynamoFlux,
    surfaceOutflowW,
    surfaceFluxWm2,
    tectonicRegime: 'none',
    plateSpeedMmYr: 0,
    volcanicFluxKm3Yr: 0,
  };

  const dynamo: DynamoRegion = {
    active: hasMetallicDynamo || hasIonicDynamo,
    ancientActive: hasMetallicDynamo || hasIonicDynamo,
    shellKind: hasMetallicDynamo ? 'metallic-hydrogen' : hasIonicDynamo ? 'ionic-water' : 'none',
    innerRadiusM: dynamoInnerM,
    outerRadiusM: dynamoOuterM,
    meanDensityKgM3: dynamoRho,
    convectivePowerW: hasMetallicDynamo ? 0.85 * surfaceOutflowW : hasIonicDynamo ? 0.45 * surfaceOutflowW : 0,
    convectiveVelocityMs: convVelMs,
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
    surfaceWarmthK: t1Bar,
    surfacePressurePa: topPressurePa,
    shape,
    heat,
    dynamo,
    zones,
    grid,
  };
}
