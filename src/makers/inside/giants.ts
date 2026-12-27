import { emptyInventory, inventory, totalMass, type Inventory } from '../../universe/elements';
import { radiusOf } from '../../universe/systems/bodies';
import { EARTH_KG, EARTH_M, G } from '../../universe/systems/record';
import { integrateHydrostaticGrid } from './hydrostatic';
import { radiogenicDecayFactor } from './rocky-icy';
import type {
  BodyClass,
  DynamoRegion,
  HeatBudget,
  InsideBodyInput,
  InsideProfile,
  ShellZone,
} from './records';

// source: Weir, Mitchell & Nellis 1996 Phys. Rev. Lett. 76, 1860 fluid hydrogen metallization at 140 GPa (1.4e11 Pa)
const METALLIC_HYDROGEN_PA = 1.4e11;
// source: Nellis et al. 1988 Science 240, 779 ionic water conductivity threshold at ~20 GPa, superionic ice >50 GPa
const SUPERIONIC_ICE_PA = 5.0e10;
// source: Guillot 2010 A&A 520, A27 radiative-convective boundary ~0.2 bar and diatomic H2/He kappa = 2/7
const KAPPA_DIATOMIC = 2 / 7;
// source: Spiegel, Burrows & Milsom 2011 ApJ 727, 57 deuterium burning threshold ~13 Jupiter masses (2.468e28 kg)
const DEUTERIUM_THRESHOLD_KG = 2.468e28;
const JUPITER_KG = 1.89819e27;

function hHeEnvelopeInventory(): Inventory {
  const inv = emptyInventory();
  inv.H = 0.738;
  inv.He = 0.248;
  inv.C = 0.004;
  inv.O = 0.006;
  inv.N = 0.002;
  inv.Ne = 0.001;
  inv.rest = 0.001;
  return inv;
}

function iceMantleInventory(): Inventory {
  const inv = emptyInventory();
  inv.O = 0.61;
  inv.H = 0.14;
  inv.C = 0.16;
  inv.N = 0.09;
  return inv;
}

function rockCoreInventory(): Inventory {
  const inv = emptyInventory();
  inv.Fe = 0.34;
  inv.O = 0.30;
  inv.Si = 0.16;
  inv.Mg = 0.14;
  inv.Ni = 0.02;
  inv.Ca = 0.02;
  inv.Al = 0.02;
  return inv;
}

export function solveGiantInside(input: InsideBodyInput): InsideProfile {
  const gasShare = Math.min(0.98, Math.max(1e-4, input.gasShare));
  const heavyShare = 1 - gasShare;
  const ironShare = Math.min(0.9, Math.max(0.05, input.ironShare));
  const waterShare = Math.min(0.95 - ironShare, Math.max(0, input.waterShare));
  const massEarth = input.massKg / EARTH_KG;
  const fluxEarth = Math.max(1e-4, input.insolationWm2 / 1361);
  const meanRadiusM = input.radiusM
    ?? radiusOf(massEarth, ironShare, waterShare, gasShare, fluxEarth, Math.max(30, input.surfaceWarmthK), Math.max(0.01, input.ageGyr)) * EARTH_M;

  const isBrownDwarf = input.massKg >= DEUTERIUM_THRESHOLD_KG;
  const isGasGiant = !isBrownDwarf && gasShare >= 0.35;
  const bodyClass: BodyClass = isBrownDwarf ? 'brown-dwarf' : isGasGiant ? 'gas-giant' : 'sub-neptune';

  const rockIronMassShare = heavyShare * (1 - waterShare);
  const iceMassShare = heavyShare * waterShare;

  // source: core and ice-mantle radial boundaries matched to heavy-element mass shares with Hubbard 1984 n=1 H/He polytrope
  const rCoreShare = Math.min(0.42, Math.cbrt(Math.max(0.001, rockIronMassShare * (isGasGiant || isBrownDwarf ? 0.16 : 0.28))));
  const rIceTopShare = iceMassShare > 0.02
    ? Math.min(0.82, Math.cbrt(rCoreShare ** 3 + iceMassShare * (isGasGiant || isBrownDwarf ? 0.25 : 0.72)))
    : rCoreShare;

  // source: integral of 3 * u^2 * sinc(pi * u) over [a, 1] equals (3 / pi^2) * (sin(pi*a)/pi - a*cos(pi*a) + 1/pi ...); normalized per zone so each shell holds its exact mass share
  const sincIntegralFrom = (a: number): number => {
    let sum = 0;
    const stepsN = 32;
    const du = (1 - a) / stepsN;
    for (let k = 0; k < stepsN; k++) {
      const uMid = a + (k + 0.5) * du;
      const arg = Math.PI * uMid;
      const sinc = arg > 1e-5 ? Math.sin(arg) / arg : 1;
      sum += 3 * uMid * uMid * sinc * du;
    }
    return Math.max(1e-4, sum);
  };
  const envIntegral = sincIntegralFrom(rIceTopShare);
  const coreWeight = rockIronMassShare / Math.max(1e-5, rCoreShare ** 3);
  const iceSpanVol = Math.max(1e-5, rIceTopShare ** 3 - rCoreShare ** 3);
  const iceWeight = iceMassShare / iceSpanVol;
  const envPeakWeight = gasShare / envIntegral;

  const topPressurePa = Math.max(1e5, input.surfacePressurePa > 0 ? input.surfacePressurePa : 1e5);
  const { grid, shape } = integrateHydrostaticGrid({
    massKg: input.massKg,
    meanRadiusM,
    spinPeriodS: input.spinPeriodS,
    surfacePressurePa: topPressurePa,
    yieldStrengthPa: 0,
    relaxationIterations: 2,
    sampleAt(u) {
      if (u <= rCoreShare) {
        const coreTaper = 1.15 - 0.30 * ((u / Math.max(1e-3, rCoreShare)) ** 2);
        return { zeroPressureDensityKgM3: 1000 * coreWeight * coreTaper, bulkModulusPa: 0, polytropicExponent: 1, zoneIndex: 0 };
      }
      if (u <= rIceTopShare) {
        const iceU = (u - rCoreShare) / Math.max(1e-3, rIceTopShare - rCoreShare);
        const iceTaper = 1.45 - 0.90 * iceU;
        return { zeroPressureDensityKgM3: 1000 * iceWeight * iceTaper, bulkModulusPa: 0, polytropicExponent: 1, zoneIndex: 1 };
      }
      // source: Hubbard 1984 Planetary Interiors n=1 polytrope profile sinc(pi*u) for H/He giants (gives C/MR^2 ~ 0.25-0.26 on Jupiter, ~0.22 on Saturn)
      const arg = Math.PI * Math.min(0.996, u);
      const sinc = arg > 1e-5 ? Math.sin(arg) / arg : 1;
      return {
        zeroPressureDensityKgM3: Math.max(0.05, 1000 * envPeakWeight * sinc),
        bulkModulusPa: 0,
        polytropicExponent: 1,
        zoneIndex: 2,
      };
    },
  });

  // source: Burrows et al. 1997 ApJ 491, 856 giant & brown dwarf Kelvin-Helmholtz cooling L ~ 3.35e17 W * (M/M_J)^1.64 * (4.5/t)^1.2
  const ageClampedGyr = Math.max(0.02, input.ageGyr);
  const khCoolingW = 3.35e17
    * ((input.massKg / JUPITER_KG) ** 1.64)
    * ((4.5 / ageClampedGyr) ** 1.2)
    * (isGasGiant || isBrownDwarf ? 1 : 0.16);
  const radiogenicW = input.massKg * rockIronMassShare * 3.5e-12 * radiogenicDecayFactor(input.ageGyr);
  const deuteriumW = isBrownDwarf && input.ageGyr < 0.15
    ? 1.5e22 * ((input.massKg / DEUTERIUM_THRESHOLD_KG) ** 2.2) * Math.exp(-input.ageGyr / 0.035)
    : 0;
  const tidalW = input.tidalPowerW ?? 0;
  const surfaceOutflowW = radiogenicW + khCoolingW + tidalW + deuteriumW;
  const areaM2 = 4 * Math.PI * meanRadiusM * meanRadiusM;
  const surfaceFluxWm2 = surfaceOutflowW / areaM2;

  const coreR = rCoreShare * meanRadiusM;
  const iceTopR = rIceTopShare * meanRadiusM;
  let metallicTopR = 0;
  let superionicTopR = coreR;
  let weatherDeckBottomR = meanRadiusM * 0.985;

  for (let i = 0; i < grid.count; i++) {
    const r = grid.radiusM[i]!;
    const p = grid.pressurePa[i]!;
    if (r > iceTopR && p >= METALLIC_HYDROGEN_PA) metallicTopR = r;
    if (r > coreR && r <= iceTopR && p >= SUPERIONIC_ICE_PA) superionicTopR = r;
    if (p >= 1e7) weatherDeckBottomR = r;
  }
  weatherDeckBottomR = Math.min(meanRadiusM - 2000, Math.max(iceTopR + 1000, weatherDeckBottomR));

  const envInv = input.elements && totalMass(input.elements) > 0 && input.elements.H > 0.4
    ? inventory(e => input.elements![e] / totalMass(input.elements!))
    : hHeEnvelopeInventory();
  const iceInv = iceMantleInventory();
  const coreInv = rockCoreInventory();

  const massBetween = (r0: number, r1: number): number => {
    const idxAt = (r: number) => Math.min(grid.count - 1, Math.max(0, Math.round((r / meanRadiusM) * (grid.count - 1))));
    return Math.max(0, (grid.enclosedMassKg[idxAt(r1)]! - grid.enclosedMassKg[idxAt(r0)]!) / input.massKg);
  };
  const meanRhoBetween = (r0: number, r1: number): number => {
    const vol = (4 * Math.PI / 3) * (r1 ** 3 - r0 ** 3);
    return vol > 0 ? (massBetween(r0, r1) * input.massKg) / vol : 1000;
  };

  const zones: ShellZone[] = [];
  const pushZone = (z: ShellZone) => {
    if (z.outerRadiusM > z.innerRadiusM + 1) zones.push(z);
  };

  pushZone({
    name: 'Heavy-element core',
    innerRadiusM: 0,
    outerRadiusM: coreR,
    massShare: massBetween(0, coreR),
    matter: 'silicate-perovskite',
    phase: 'solid',
    convection: 'conductive',
    burning: isBrownDwarf && deuteriumW > 0 ? 'deuterium' : 'none',
    meanDensityKgM3: meanRhoBetween(0, coreR),
    electricalConductivitySm: 2e4,
    elements: coreInv,
  });

  if (iceTopR > coreR + 1000) {
    if (superionicTopR > coreR + 1000) {
      pushZone({
        name: 'Superionic ice mantle',
        innerRadiusM: coreR,
        outerRadiusM: superionicTopR,
        massShare: massBetween(coreR, superionicTopR),
        matter: 'high-pressure-ice',
        phase: 'solid',
        convection: 'convective',
        burning: 'none',
        meanDensityKgM3: meanRhoBetween(coreR, superionicTopR),
        // source: Millot et al. 2018 Nature Phys. 14, 297 superionic water ionic conductivity ~1e3-1e4 S/m
        electricalConductivitySm: 3e3,
        elements: iceInv,
      });
    }
    const ionicBottom = Math.max(coreR, superionicTopR);
    if (iceTopR > ionicBottom + 1000) {
      pushZone({
        name: 'Ionic water-ammonia ocean',
        innerRadiusM: ionicBottom,
        outerRadiusM: iceTopR,
        massShare: massBetween(ionicBottom, iceTopR),
        matter: 'water-ocean',
        phase: 'supercritical',
        convection: 'convective',
        burning: 'none',
        meanDensityKgM3: meanRhoBetween(ionicBottom, iceTopR),
        // source: Nellis et al. 1988 Science 240, 779 ionic fluid water electrical conductivity ~2000 S/m
        electricalConductivitySm: 2e3,
        elements: iceInv,
      });
    }
  }

  let molBottomR = iceTopR;
  if (metallicTopR > iceTopR + 1000) {
    pushZone({
      name: 'Metallic hydrogen envelope',
      innerRadiusM: iceTopR,
      outerRadiusM: metallicTopR,
      massShare: massBetween(iceTopR, metallicTopR),
      matter: 'metallic-hydrogen',
      phase: 'metallic-fluid',
      convection: 'convective',
      burning: isBrownDwarf && deuteriumW > 0 ? 'deuterium' : 'none',
      meanDensityKgM3: meanRhoBetween(iceTopR, metallicTopR),
      // source: French et al. 2012 ApJS 202, 5 Jovian metallic hydrogen conductivity ~2e5 S/m
      electricalConductivitySm: 2e5,
      elements: envInv,
    });
    molBottomR = metallicTopR;
  }

  if (weatherDeckBottomR > molBottomR + 500) {
    pushZone({
      name: 'Molecular hydrogen envelope',
      innerRadiusM: molBottomR,
      outerRadiusM: weatherDeckBottomR,
      massShare: massBetween(molBottomR, weatherDeckBottomR),
      matter: 'molecular-hydrogen',
      phase: 'supercritical',
      convection: 'convective',
      burning: 'none',
      meanDensityKgM3: meanRhoBetween(molBottomR, weatherDeckBottomR),
      electricalConductivitySm: 1,
      elements: envInv,
    });
  }

  pushZone({
    name: 'Cloud and weather decks',
    innerRadiusM: Math.max(molBottomR, weatherDeckBottomR),
    outerRadiusM: meanRadiusM,
    massShare: massBetween(Math.max(molBottomR, weatherDeckBottomR), meanRadiusM),
    matter: 'cloud-deck',
    phase: 'gas',
    convection: 'advective-jet',
    burning: 'none',
    meanDensityKgM3: meanRhoBetween(Math.max(molBottomR, weatherDeckBottomR), meanRadiusM),
    electricalConductivitySm: 1e-8,
    elements: envInv,
  });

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

    // source: Guillot 2010 dry H2/He adiabat T = T_1bar * P_bar^(2/7) moderated by degenerate compression at Mbar pressures
    const adiabatK = t1Bar * (pBar ** KAPPA_DIATOMIC) / (1 + 0.032 * (Math.log10(Math.max(1, pBar)) ** 1.7));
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
