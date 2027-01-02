import * as det from '../../../../core/math/det';
import { integrateHydrostaticGrid } from '../../../../core/physics/dynamics/hydrostatic';
import { emptyInventory, inventory, totalMass, type Inventory } from '../../../../universe/elements';
import { solid } from '../../../../universe/systems/bodies';
import { EARTH_KG, EARTH_M } from '../../../../universe/systems/record';
import { coreConvectionMS, coreState } from '../core';
import { EOS } from '../eos';
import { radiogenicDecayFactor, SILICATE_RADIOGENIC_W_KG } from '../../../../core/physics/matter/interior/own-heat';
import { ROCK_CONDUCTIVITY_WMK, surfaceHeat } from '../heat';
import { labelZones } from '../ices';
import { shellMetricsOf } from '../../../../core/physics/dynamics/hydrostatic';
import type { DynamoRegion, HeatBudget, InsideBodyInput, InsideProfile, Mineral, ShellZone } from '../records';
import { carbonShares } from './carbon-mix';

// source: Kennedy & Kennedy 1976 J. Geophys. Res. 81, 2467, graphite turns to diamond at P = 1.94 GPa + 2.5 MPa per °C.
export const diamondFromPa = (warmthK: number) => 1.94e9 + 2.5e6 * Math.max(0, warmthK - 273.15);
// source: thermal conductivity, silicon carbide and diamond at mantle warmth about 50 and 150 W/mK, from memory. THEORY.
const CONDUCTS_WMK = { silicate: ROCK_CONDUCTIVITY_WMK, carbide: 50, free: 150 } as const;
// source: ESTIMATE after Unterborn et al. 2014 ApJ 793, 124: stiff, well conducting carbon mantles give little melt and lose their heat fast. THEORY.
const MELTS_AS_SILICATE = 1;
// source: ESTIMATE, a core stirred by under a hundredth of the heat its adiabat carries holds no dynamo.
const LEAST_STIR = 0.01;
// source: Bundy et al. 1996 Carbon 34, 141, graphite, diamond and liquid carbon meet near 4500 K; a mantle hotter than that runs and carries its heat by stirring, so conduction cannot heat it further.
const MELTS_K = 4500;

function carbonVolumes(input: InsideBodyInput, mantle: Inventory) {
  const iron = Math.min(1, Math.max(0, input.ironShare));
  const shares = carbonShares(mantle), rock = 1 - iron;
  const volumes = [
    iron / EOS.iron.zeroPressureDensityKgM3, rock * shares.silicate / EOS.mantle.zeroPressureDensityKgM3,
    rock * shares.carbide / EOS.siliconCarbide.zeroPressureDensityKgM3, rock * shares.free / EOS.diamond.zeroPressureDensityKgM3,
  ];
  const total = volumes.reduce((a, b) => a + b, 0);
  let inside = 0;
  const tops = volumes.map(volume => det.cbrt((inside += volume) / total));
  return { iron, shares, core: tops[0]!, silicate: tops[1]!, carbide: tops[2]!, conductsWmK: rock > 0
    ? CONDUCTS_WMK.silicate * shares.silicate + CONDUCTS_WMK.carbide * shares.carbide + CONDUCTS_WMK.free * shares.free : CONDUCTS_WMK.silicate };
}

function structure(input: InsideBodyInput, layers: ReturnType<typeof carbonVolumes>, radiusM: number) {
  const materialAt = (u: number, pressurePa: number) => {
    if (u <= layers.core && layers.iron > 0.005) return { ...EOS.iron, zoneIndex: 0 };
    if (u <= layers.silicate) return { ...EOS.mantle, zoneIndex: 1 };
    if (u <= layers.carbide) return { ...EOS.siliconCarbide, zoneIndex: 2 };
    return pressurePa >= diamondFromPa(input.surfaceWarmthK + 1000) ? { ...EOS.diamond, zoneIndex: 3 } : { ...EOS.graphite, zoneIndex: 4 };
  };
  const made = integrateHydrostaticGrid({
    massKg: input.massKg, meanRadiusM: radiusM, spinPeriodS: input.spinPeriodS, surfacePressurePa: input.surfacePressurePa,
    yieldStrengthPa: 1e7, relaxationIterations: 6, sampleAt: materialAt,
  });
  return { ...made, materialAt };
}

const RADIUS_PASSES = 24;

export function carbonRadiusM(input: InsideBodyInput, mantle: Inventory): number {
  const layers = carbonVolumes(input, mantle);
  let radiusM = solid(input.massKg / EARTH_KG, layers.iron, 0) * EARTH_M;
  for (let pass = 0; pass < RADIUS_PASSES; pass++) {
    const { grid, materialAt } = structure(input, layers, radiusM), node = grid.count >> 1;
    const material = materialAt(node / (grid.count - 1), grid.pressurePa[node]!);
    const free = material.zeroPressureDensityKgM3 * det.pow(1 + material.polytropicExponent * grid.pressurePa[node]! / material.bulkModulusPa, 1 / material.polytropicExponent);
    radiusM *= det.cbrt(grid.densityKgM3[node]! / free);
  }
  return radiusM;
}

function pure(get: Partial<Inventory>): Inventory {
  const whole = { ...emptyInventory(), ...get }, sum = totalMass(whole);
  return inventory(e => whole[e] / sum);
}

export function solveCarbonInside(input: InsideBodyInput, mantle: Inventory): InsideProfile {
  const layers = carbonVolumes(input, mantle);
  const meanRadiusM = input.radiusM ?? carbonRadiusM(input, mantle);
  const rocky = surfaceHeat({ ...input, radiusM: meanRadiusM, waterShare: 0 });
  const { grid, shape } = structure(input, layers, meanRadiusM);
  const coreRadiusM = layers.iron > 0.005 ? layers.core * meanRadiusM : 0;
  const areaM2 = 4 * Math.PI * meanRadiusM * meanRadiusM;
  const faster = layers.conductsWmK / CONDUCTS_WMK.silicate;
  const coolingTauGyr = rocky.coolingTauGyr / faster;
  const secularW = rocky.secularAtAgeW * det.exp(input.ageGyr / Math.max(0.08, rocky.coolingTauGyr))
    * (rocky.coolingTauGyr / coolingTauGyr) * det.exp(-input.ageGyr / Math.max(0.02, coolingTauGyr));
  const radiogenicW = input.massKg * (1 - layers.iron) * (1 - layers.shares.free) * SILICATE_RADIOGENIC_W_KG * radiogenicDecayFactor(input.ageGyr);
  const surfaceOutflowW = radiogenicW + secularW + rocky.tidalW;
  const surfaceFluxWm2 = surfaceOutflowW / areaM2;
  const volcanicFluxKm3Yr = rocky.volcanicFluxKm3Yr * layers.shares.silicate * MELTS_AS_SILICATE;
  const coreInv = pure({ Fe: 0.93, Ni: 0.05, C: 0.02 });
  const surface = {
    ...rocky, waterShare: 0, rCoreShare: coreRadiusM / meanRadiusM, coolingTauGyr, secularAtAgeW: secularW,
    surfaceFluxWm2, surfaceOutflowW, tectonicRegime: 'stagnant-lid' as const,
  };
  const core = coreState({ ...input, ageGyr: input.ageGyr, layerInventories: undefined }, surface, {
    coreInv, mantleInv: mantle, crustInv: mantle, waterInv: emptyInventory(), crustThickM: 0, grid, shape, coreRadiusM, rockTopM: meanRadiusM,
  });

  let graphiteFromM = meanRadiusM;
  for (let i = grid.count - 1; i >= 0 && grid.pressurePa[i]! < diamondFromPa(input.surfaceWarmthK + 1000); i--) graphiteFromM = grid.radiusM[i]!;
  const { massBetween, rhoBetween } = shellMetricsOf(grid, meanRadiusM, input.massKg);
  const zones: ShellZone[] = [];
  const shell = (name: string, innerRadiusM: number, outerRadiusM: number, matter: ShellZone['matter'], mineral: Mineral | undefined,
    conductivity: number, elements: Inventory, phase: ShellZone['phase'] = 'solid') => {
    if (outerRadiusM <= innerRadiusM + 1) return;
    zones.push({
      name, innerRadiusM, outerRadiusM, matter, ...mineral && { mineral }, phase, elements,
      convection: 'conductive', burning: 'none', massShare: massBetween(innerRadiusM, outerRadiusM),
      meanDensityKgM3: rhoBetween(innerRadiusM, outerRadiusM),
      electricalConductivitySm: conductivity,
    });
  };
  const innerM = core.innerCoreRadiusM, silicateM = layers.silicate * meanRadiusM, carbideM = Math.max(silicateM, layers.carbide * meanRadiusM);
  shell('Inner core', 0, innerM, 'iron-nickel', undefined, 1.1e6, coreInv);
  shell(innerM > 1 ? 'Outer core' : 'Liquid core', innerM, coreRadiusM, 'iron-alloy', undefined, 8.5e5, coreInv, 'liquid');
  shell('Silicate mantle', coreRadiusM, silicateM, 'silicate-rock', undefined, 0.05, pure({ ...mantle, C: 0 }));
  shell('Silicon carbide mantle', silicateM, carbideM, 'silicate-rock', 'silicon-carbide', 1, pure({ Si: 0.7, C: 0.3 }));
  const freeFromM = Math.max(carbideM, coreRadiusM), crustFromM = Math.max(freeFromM, graphiteFromM);
  shell('Diamond layer', freeFromM, crustFromM, 'silicate-rock', 'diamond', 1e-3, pure({ C: 1 }));
  shell('Graphite crust', crustFromM, meanRadiusM, 'basalt-granite', 'graphite', 2e4, pure({ C: 1 }));
  labelZones(zones, grid.radiusM, grid.zoneIndex);

  const spinS = Math.max(100, Math.abs(input.spinPeriodS));
  const shellM = Math.max(0, coreRadiusM - innerM);
  const convectiveVelocityMs = core.coreBuoyancyFluxWm2 > 0 && shellM > 0 ? coreConvectionMS(core.coreBuoyancyFluxWm2, spinS) : 0;
  const conducted = surfaceFluxWm2 / (2 * meanRadiusM * layers.conductsWmK);
  for (let i = 0; i < grid.count; i++) {
    const r = grid.radiusM[i]!;
    const mantleBaseK = Math.min(MELTS_K, input.surfaceWarmthK + conducted * (meanRadiusM * meanRadiusM - coreRadiusM * coreRadiusM));
    grid.warmthK[i] = r <= coreRadiusM
      ? Math.max(core.centerWarmthK, mantleBaseK) - (Math.max(core.centerWarmthK, mantleBaseK) - mantleBaseK) * det.whole(r / Math.max(1, coreRadiusM), 2)
      : Math.min(MELTS_K, input.surfaceWarmthK + conducted * (meanRadiusM * meanRadiusM - r * r));
    grid.flowMs[i] = r <= coreRadiusM && r >= innerM && core.convectiveCoreW > 0 ? convectiveVelocityMs : 0;
  }

  const heat: HeatBudget = {
    radiogenicW, primordialCoolingW: secularW, tidalW: rocky.tidalW, nuclearW: 0,
    coreOutflowW: core.coreOutflowW, coreAdiabaticW: core.coreAdiabaticW, coreBuoyancyFluxWm2: core.coreBuoyancyFluxWm2,
    surfaceOutflowW, surfaceFluxWm2, tectonicRegime: 'stagnant-lid', plateSpeedMmYr: 0, volcanicFluxKm3Yr,
  };
  const turning = core.convectiveCoreW > LEAST_STIR * core.coreAdiabaticW && shellM > 2e4;
  const dynamo: DynamoRegion = {
    active: turning, ancientActive: core.ancientActive, shellKind: turning ? 'iron-core' : 'none',
    innerRadiusM: innerM, outerRadiusM: coreRadiusM,
    meanDensityKgM3: shellM > 0 ? rhoBetween(innerM, coreRadiusM) : 1e4,
    convectivePowerW: core.convectiveCoreW, convectiveVelocityMs,
    rossbyNumber: shellM > 0 && convectiveVelocityMs > 0 ? convectiveVelocityMs * spinS / (2 * Math.PI * shellM) : 0,
  };
  return {
    id: input.id, seed: input.seed, faceSeed: input.faceSeed ?? input.seed, kept: input.kept, bodyClass: 'rocky',
    massKg: input.massKg, ageGyr: input.ageGyr, spinPeriodS: input.spinPeriodS, surfaceWarmthK: input.surfaceWarmthK,
    surfacePressurePa: input.surfacePressurePa, shape, heat, dynamo, zones, grid,
  };
}
