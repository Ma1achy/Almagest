import { emptyInventory, enrich, inventory, totalMass, type Inventory } from '../../universe/elements';
import { solar } from '../../universe/time/solar';
import { dwarf, life } from '../../universe/systems/bodies';
import { crustHeat } from '../../universe/systems/stars/compact';
import { G, STEFAN, SUN_K, SUN_KG, SUN_M } from '../../universe/systems/record';
import { integrateHydrostaticGrid, shellMetricsOf } from './hydrostatic';
import type {
  BodyClass,
  DynamoRegion,
  HeatBudget,
  InsideBodyInput,
  InsideProfile,
  NuclearReaction,
  ShellZone,
} from './records';

const LIGHT_C = 299792458;
const PROTON_KG = 1.67262192e-27;
const BOLTZMANN = 1.380649e-23;
const HBAR = 1.054571817e-34;

function birthStarInventory(input: InsideBodyInput): Inventory {
  if (input.elements && totalMass(input.elements) > 0) {
    const s = totalMass(input.elements);
    return inventory(e => input.elements![e] / s);
  }
  const base = enrich(solar, input.metallicityDex ?? 0);
  const s = totalMass(base);
  return inventory(e => base[e] / s);
}

function burnedInventory(birth: Inventory, hDepletion01: number, cnoCatalyzed: boolean, tripleAlphaShare01 = 0): Inventory {
  const dH = birth.H * Math.min(1, Math.max(0, hDepletion01));
  const afterH = emptyInventory();
  for (const key of Object.keys(birth) as (keyof Inventory)[]) afterH[key] = birth[key];
  afterH.H = Math.max(0, birth.H - dH);
  afterH.He = birth.He + dH;

  if (cnoCatalyzed && hDepletion01 > 0.02) {
    // source: Kippenhahn, Weigert & Weiss 2012 ch. 18.5 CNO cycle converts ~95% of C and part of O into N-14 equilibrium
    const cToN = afterH.C * 0.88 * Math.min(1, hDepletion01 * 4);
    const oToN = afterH.O * 0.35 * Math.min(1, hDepletion01 * 2);
    afterH.C -= cToN;
    afterH.O -= oToN;
    afterH.N += cToN + oToN;
  }

  if (tripleAlphaShare01 > 0) {
    // source: Salpeter 1952 ApJ 115, 326 triple-alpha and C12(alpha,gamma)O16 converting He into ~40% C + 60% O
    const dHe = afterH.He * Math.min(1, Math.max(0, tripleAlphaShare01));
    afterH.He -= dHe;
    afterH.C += 0.42 * dHe;
    afterH.O += 0.58 * dHe;
  }

  const sum = totalMass(afterH);
  return sum > 0 ? inventory(e => afterH[e] / sum) : birth;
}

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

function neutronCrustInventory(): Inventory {
  const inv = emptyInventory();
  inv.Fe = 0.82;
  inv.Ni = 0.12;
  inv.Si = 0.03;
  inv.rest = 0.03;
  return inv;
}

function coolingHeatBudget(lumW: number, meanRadiusM: number, coreOutflowW = lumW): HeatBudget {
  return {
    radiogenicW: 0,
    primordialCoolingW: lumW,
    tidalW: 0,
    nuclearW: 0,
    coreOutflowW,
    coreAdiabaticW: 0,
    coreBuoyancyFluxWm2: 0,
    surfaceOutflowW: lumW,
    surfaceFluxWm2: lumW / (4 * Math.PI * meanRadiusM * meanRadiusM),
    tectonicRegime: 'none',
    plateSpeedMmYr: 0,
    volcanicFluxKm3Yr: 0,
  };
}

function solveRemnantInside(input: InsideBodyInput): InsideProfile {
  const rem = input.remnant!;
  const coolingGyr = Math.max(1e-7, rem.coolingAgeGyr);
  const massSun = input.massKg / SUN_KG;

  if (rem.kind === 'black hole') {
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
    const hawkingW = 4 * Math.PI * horizonM * horizonM * STEFAN * (hawkingK ** 4);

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

  if (rem.kind === 'neutron star') {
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
    const lumW = 4 * Math.PI * meanRadiusM * meanRadiusM * STEFAN * (surfK ** 4);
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

  // source: Nauenberg 1972 ApJ 175, 417 relativistic white-dwarf mass-radius relation (matching remnant.ts)
  const xRel = Math.min(0.98, (massSun / 1.454) ** (2 / 3));
  const wdRadiusSun = 0.01125 * Math.sqrt(Math.max(1e-4, 1 / xRel - xRel));
  const meanRadiusM = input.radiusM ?? wdRadiusSun * SUN_M;
  // source: Mestel 1952 MNRAS 112, 583 white dwarf cooling luminosity
  const wdLumSun = (0.0088 * (massSun ** (5 / 7)) / coolingGyr) ** 1.4;
  const surfK = input.starTemperatureK && input.starTemperatureK > 0
    ? input.starTemperatureK
    : Math.min(1e5, SUN_K * ((wdLumSun / (wdRadiusSun * wdRadiusSun)) ** 0.25));
  const lumW = 4 * Math.PI * meanRadiusM * meanRadiusM * STEFAN * (surfK ** 4);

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
  const coreK = Math.max(surfK * 2, 7e7 * ((lumW / 3.828e26) ** (2 / 7)));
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

export function solveStarInside(input: InsideBodyInput): InsideProfile {
  if (input.remnant) return solveRemnantInside(input);

  const massSun = Math.max(0.075, input.massKg / SUN_KG);
  const msFit = dwarf(massSun);
  const msLifeGyr = life(massSun);
  const meanRadiusM = input.radiusM ?? msFit.radius * SUN_M;
  const radiusSun = meanRadiusM / SUN_M;
  const teffK = input.starTemperatureK && input.starTemperatureK > 0
    ? input.starTemperatureK
    : input.surfaceWarmthK > 800
      ? input.surfaceWarmthK
      : msFit.temperature;
  const lumW = 4 * Math.PI * meanRadiusM * meanRadiusM * STEFAN * (teffK ** 4);
  const surfaceG = (G * input.massKg) / (meanRadiusM * meanRadiusM);
  // source: Gray 2005 Observation and Analysis of Stellar Photospheres ch. 9 photospheric pressure P ~ (2/3) g / kappa_R (~1e4 Pa on Sun)
  const photospherePa = Math.max(1, 1.05e4 * (surfaceG / 274) * ((SUN_K / Math.max(1500, teffK)) ** 0.65));

  const isEvolvedGiant = input.ageGyr > msLifeGyr || radiusSun > 2.4 * msFit.radius;
  const bodyClass: BodyClass = isEvolvedGiant ? 'giant-star' : 'main-sequence';
  const ageFractionMs = Math.min(1, Math.max(0, input.ageGyr / Math.max(1e-4, msLifeGyr)));
  const birthInv = birthStarInventory(input);

  // source: Chabrier & Baraffe 1997 A&A 327, 1039 full convection <0.35 M_sun; Kippenhahn et al. 2012 ch. 22 CNO convective core >1.25 M_sun
  const fullyConvective = !isEvolvedGiant && massSun < 0.35;
  const upperMainSequence = !isEvolvedGiant && massSun > 1.25;

  const { grid, shape } = integrateHydrostaticGrid({
    massKg: input.massKg,
    meanRadiusM,
    spinPeriodS: input.spinPeriodS,
    surfacePressurePa: photospherePa,
    yieldStrengthPa: 0,
    relaxationIterations: 3,
    sampleAt(u) {
      if (isEvolvedGiant) {
        const coreDrop = Math.exp(-((u / 0.04) ** 2)) * 8e4;
        const envDrop = Math.max(1e-7, (1 - u) ** 2.4) * 1.2;
        return { zeroPressureDensityKgM3: coreDrop + envDrop, bulkModulusPa: 0, polytropicExponent: 1, zoneIndex: 0 };
      }
      const exponent = fullyConvective ? 1.5 : 3.2;
      const profile = Math.max(1e-6, (1 - u * u) ** exponent);
      return { zeroPressureDensityKgM3: 1.5e5 * profile, bulkModulusPa: 0, polytropicExponent: 1, zoneIndex: 0 };
    },
  });

  const { massBetween, rhoBetween } = shellMetricsOf(grid, meanRadiusM, input.massKg);

  const zones: ShellZone[] = [];
  let dynamoInnerM = 0;
  let dynamoOuterM = 0;
  let coreBurnEndM = 0;
  let shellBurnRangeM: readonly [number, number] | null = null;

  if (isEvolvedGiant) {
    const postMsShare = Math.min(1, Math.max(0, (input.ageGyr - msLifeGyr) / Math.max(1e-4, 0.12 * msLifeGyr)));
    const rCore = Math.max(0.008, Math.min(0.06, 0.03 * (msFit.radius / radiusSun) * 6)) * meanRadiusM;
    const rShell = Math.min(0.14 * meanRadiusM, rCore * 2.1);
    const massiveTripleAlpha = massSun >= 8 && postMsShare > 0.55;
    const heBurning = postMsShare > 0.25 || radiusSun > 8;
    const coreReaction: NuclearReaction = massiveTripleAlpha ? 'carbon-oxygen-shell' : heBurning ? 'triple-alpha' : 'none';
    const coreInv = burnedInventory(birthInv, 1, true, heBurning ? Math.min(0.95, 0.3 + 0.7 * postMsShare) : 0);
    const shellInv = burnedInventory(birthInv, 0.65, true, 0);
    const envInv = burnedInventory(birthInv, 0.04, true, 0);

    zones.push(
      {
        name: heBurning ? 'Helium-burning core' : 'Inert helium core',
        innerRadiusM: 0,
        outerRadiusM: rCore,
        massShare: massBetween(0, rCore),
        matter: 'helium-core',
        phase: heBurning ? 'plasma' : 'degenerate',
        convection: heBurning ? 'convective' : 'conductive',
        burning: coreReaction,
        meanDensityKgM3: rhoBetween(0, rCore),
        electricalConductivitySm: 1e8,
        elements: coreInv,
      },
      {
        name: 'Hydrogen-burning shell',
        innerRadiusM: rCore,
        outerRadiusM: rShell,
        massShare: massBetween(rCore, rShell),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: 'radiative',
        burning: 'cno-cycle',
        meanDensityKgM3: rhoBetween(rCore, rShell),
        electricalConductivitySm: 5e6,
        elements: shellInv,
      },
      {
        name: 'Deep convective envelope',
        innerRadiusM: rShell,
        outerRadiusM: meanRadiusM,
        massShare: massBetween(rShell, meanRadiusM),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: 'convective',
        burning: 'none',
        meanDensityKgM3: rhoBetween(rShell, meanRadiusM),
        electricalConductivitySm: 2e4,
        elements: envInv,
      },
    );
    dynamoInnerM = rShell;
    dynamoOuterM = meanRadiusM;
    coreBurnEndM = heBurning ? rCore : 0;
    shellBurnRangeM = [rCore, rShell];
  } else if (fullyConvective) {
    const mixedInv = burnedInventory(birthInv, 0.35 * ageFractionMs, false, 0);
    const rBurn = 0.28 * meanRadiusM;
    zones.push(
      {
        name: 'Convective burning core',
        innerRadiusM: 0,
        outerRadiusM: rBurn,
        massShare: massBetween(0, rBurn),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: 'convective',
        burning: 'pp-chain',
        meanDensityKgM3: rhoBetween(0, rBurn),
        electricalConductivitySm: 2e6,
        elements: mixedInv,
      },
      {
        name: 'Convective envelope',
        innerRadiusM: rBurn,
        outerRadiusM: meanRadiusM,
        massShare: massBetween(rBurn, meanRadiusM),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: 'convective',
        burning: 'none',
        meanDensityKgM3: rhoBetween(rBurn, meanRadiusM),
        electricalConductivitySm: 5e4,
        elements: mixedInv,
      },
    );
    dynamoInnerM = 0;
    dynamoOuterM = meanRadiusM;
    coreBurnEndM = rBurn;
  } else if (upperMainSequence) {
    // source: Kippenhahn et al. 2012 convective CNO core grows from ~0.16 R at 1.3 M_sun to ~0.36 R in O stars
    const rCore = Math.min(0.38, 0.14 + 0.08 * Math.log10(massSun)) * meanRadiusM;
    const coreInv = burnedInventory(birthInv, 0.92 * ageFractionMs, true, 0);
    zones.push(
      {
        name: 'Convective CNO core',
        innerRadiusM: 0,
        outerRadiusM: rCore,
        massShare: massBetween(0, rCore),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: 'convective',
        burning: 'cno-cycle',
        meanDensityKgM3: rhoBetween(0, rCore),
        electricalConductivitySm: 1e7,
        elements: coreInv,
      },
      {
        name: 'Radiative envelope',
        innerRadiusM: rCore,
        outerRadiusM: meanRadiusM,
        massShare: massBetween(rCore, meanRadiusM),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: 'radiative',
        burning: 'none',
        meanDensityKgM3: rhoBetween(rCore, meanRadiusM),
        electricalConductivitySm: 2e5,
        elements: birthInv,
      },
    );
    dynamoInnerM = 0;
    dynamoOuterM = rCore;
    coreBurnEndM = rCore;
  } else {
    // source: Bahcall, Serenelli & Basu 2005 ApJL 621, L85 solar radiative core <0.25 R, tachocline / convection zone at 0.713 R
    const rCore = 0.25 * meanRadiusM;
    const czBaseShare = Math.min(0.985, Math.max(0.45, 0.713 + 0.30 * (massSun - 1)));
    const rCz = czBaseShare * meanRadiusM;
    const cnoDominant = massSun > 1.12;
    const coreInv = burnedInventory(birthInv, 0.92 * ageFractionMs, cnoDominant, 0);

    zones.push(
      {
        name: 'Nuclear-burning core',
        innerRadiusM: 0,
        outerRadiusM: rCore,
        massShare: massBetween(0, rCore),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: 'radiative',
        burning: cnoDominant ? 'cno-cycle' : 'pp-chain',
        meanDensityKgM3: rhoBetween(0, rCore),
        electricalConductivitySm: 8e6,
        elements: coreInv,
      },
      {
        name: 'Radiative zone',
        innerRadiusM: rCore,
        outerRadiusM: rCz,
        massShare: massBetween(rCore, rCz),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: 'radiative',
        burning: 'none',
        meanDensityKgM3: rhoBetween(rCore, rCz),
        electricalConductivitySm: 1.5e6,
        elements: birthInv,
      },
      {
        name: 'Convective envelope',
        innerRadiusM: rCz,
        outerRadiusM: meanRadiusM,
        massShare: massBetween(rCz, meanRadiusM),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: 'convective',
        burning: 'none',
        meanDensityKgM3: rhoBetween(rCz, meanRadiusM),
        electricalConductivitySm: 6e4,
        elements: birthInv,
      },
    );
    dynamoInnerM = rCz;
    dynamoOuterM = meanRadiusM;
    coreBurnEndM = rCore;
  }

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
  const lumSun = lumW / 3.828e26;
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
