import { METHANE_VAPOUR, WATER_VAPOUR } from '../../../core/physics/matter/vapour';
import { seawaterIndex } from '../../../core/physics/light/gas/planet-albedo';
import { boilingK, solvents } from '../../../core/physics/matter/solvents';
import type { Gases } from '../../../universe/systems/air/sea';

export type LiquidKind = 'water' | 'brine' | 'methane' | 'lava' | 'ammonia-water';
export type OpticalBase = 'water' | 'hydrocarbon' | 'opaque';

export interface LiquidRecord {
  readonly id: string;
  readonly kind: LiquidKind;
  readonly baseDensityKgM3: number;
  readonly refractiveIndex: number;
  readonly tensionOverDensityM3S2: number;
  readonly kinematicViscosityM2S: number;
  readonly freezingAt1AtmK: number;
  readonly boilingAt1AtmK: number;
  readonly latentHeatVaporisationJPerMol: number;
  readonly triplePressurePa: number;
  readonly bulkModulusPa: number;
  readonly thermalExpansionPerK: number;
  readonly halineContractionPerGKg: number;
  readonly referenceWarmthK: number;
  readonly referenceSaltGKg: number;
  readonly opticalBase: OpticalBase;
  readonly hydrocarbonHazePerM: number;
  readonly foamLifeRatio: number;
  readonly glowsAboveK: number;
}

// source: src/makers/land/sea/rust/water/src/lib.rs Record (SEA, METHANE, LAVA) and alien/world.rs Solvent, CRC Handbook physical properties
export const LIQUID_RECORDS: Readonly<Record<LiquidKind, LiquidRecord>> = {
  water: {
    id: 'water',
    kind: 'water',
    baseDensityKgM3: 999,
    refractiveIndex: seawaterIndex,
    tensionOverDensityM3S2: 7.3e-5,
    kinematicViscosityM2S: 1.05e-6,
    freezingAt1AtmK: solvents['water'].melt,
    boilingAt1AtmK: solvents['water'].boil,
    latentHeatVaporisationJPerMol: solvents['water'].vap,
    triplePressurePa: WATER_VAPOUR.triplePressurePa,
    bulkModulusPa: 2.2e9,
    thermalExpansionPerK: 2.1e-4,
    halineContractionPerGKg: 7.7e-4,
    referenceWarmthK: 288.15,
    referenceSaltGKg: 0,
    opticalBase: 'water',
    hydrocarbonHazePerM: 0,
    foamLifeRatio: 1,
    glowsAboveK: 0,
  },
  brine: {
    id: 'brine',
    kind: 'brine',
    baseDensityKgM3: 999,
    refractiveIndex: 1.368,
    tensionOverDensityM3S2: 7.6e-5,
    kinematicViscosityM2S: 1.45e-6,
    freezingAt1AtmK: solvents['brine'].melt,
    boilingAt1AtmK: solvents['brine'].boil,
    latentHeatVaporisationJPerMol: solvents['brine'].vap,
    triplePressurePa: WATER_VAPOUR.triplePressurePa,
    bulkModulusPa: 2.4e9,
    thermalExpansionPerK: 2.4e-4,
    halineContractionPerGKg: 7.7e-4,
    referenceWarmthK: 288.15,
    referenceSaltGKg: 0,
    opticalBase: 'water',
    hydrocarbonHazePerM: 0,
    foamLifeRatio: 1.25,
    glowsAboveK: 0,
  },
  'ammonia-water': {
    id: 'ammonia-water',
    kind: 'ammonia-water',
    baseDensityKgM3: 895,
    refractiveIndex: 1.35,
    tensionOverDensityM3S2: 5.8e-5,
    kinematicViscosityM2S: 1.8e-6,
    freezingAt1AtmK: solvents['ammonia-water'].melt,
    boilingAt1AtmK: solvents['ammonia-water'].boil,
    latentHeatVaporisationJPerMol: solvents['ammonia-water'].vap,
    triplePressurePa: 400,
    bulkModulusPa: 1.9e9,
    thermalExpansionPerK: 3.0e-4,
    halineContractionPerGKg: 5.0e-4,
    referenceWarmthK: 230.0,
    referenceSaltGKg: 0,
    opticalBase: 'water',
    hydrocarbonHazePerM: 0,
    foamLifeRatio: 0.6,
    glowsAboveK: 0,
  },
  methane: {
    id: 'methane',
    kind: 'methane',
    baseDensityKgM3: 550,
    refractiveIndex: 1.28,
    tensionOverDensityM3S2: 3.3e-5,
    kinematicViscosityM2S: 4.0e-7,
    freezingAt1AtmK: solvents['methane'].melt,
    boilingAt1AtmK: solvents['methane'].boil,
    latentHeatVaporisationJPerMol: solvents['methane'].vap,
    triplePressurePa: METHANE_VAPOUR.triplePressurePa,
    bulkModulusPa: 0.9e9,
    thermalExpansionPerK: 2.0e-3,
    halineContractionPerGKg: 0,
    referenceWarmthK: 94.0,
    referenceSaltGKg: 0,
    opticalBase: 'hydrocarbon',
    hydrocarbonHazePerM: 0.05,
    foamLifeRatio: 0.15,
    glowsAboveK: 0,
  },
  lava: {
    id: 'lava',
    kind: 'lava',
    baseDensityKgM3: 2650,
    refractiveIndex: 1.6,
    tensionOverDensityM3S2: 1.35e-4,
    kinematicViscosityM2S: 0.03,
    freezingAt1AtmK: solvents.rock.melt,
    boilingAt1AtmK: solvents.rock.boil,
    latentHeatVaporisationJPerMol: solvents.rock.vap,
    triplePressurePa: 0,
    bulkModulusPa: 1.8e10,
    thermalExpansionPerK: 5.0e-5,
    halineContractionPerGKg: 0,
    referenceWarmthK: 1550.0,
    referenceSaltGKg: 0,
    opticalBase: 'opaque',
    hydrocarbonHazePerM: 0,
    foamLifeRatio: 0,
    glowsAboveK: 1000,
  },
};

// source: Freezing point depression of NaCl brine ~0.058 K per (g/kg).
export function freezingWarmthK(record: LiquidRecord, saltGKg: number): number {
  if (record.kind === 'water' || record.kind === 'brine') {
    return Math.max(251.9, 273.15 - 0.058 * Math.max(0, saltGKg));
  }
  return record.freezingAt1AtmK;
}

export function boilingWarmthK(record: LiquidRecord, pressurePa: number): number {
  return boilingK({ id: record.kind, boil: record.boilingAt1AtmK, vap: record.latentHeatVaporisationJPerMol }, pressurePa);
}

// source: linearised UNESCO seawater & fluid equation of state with secant bulk modulus compressibility
export function liquidDensityKgM3(record: LiquidRecord, warmthK: number, saltGKg: number, pressurePa: number): number {
  const thermal = -record.thermalExpansionPerK * Math.max(-30, warmthK - record.referenceWarmthK);
  const haline = record.halineContractionPerGKg * Math.max(0, saltGKg - record.referenceSaltGKg);
  const compression = Math.max(0, pressurePa - 101325) / Math.max(record.bulkModulusPa, 1e6);
  const factor = Math.max(0.4, Math.min(1.8, 1 + thermal + haline + compression));
  return record.baseDensityKgM3 * factor;
}

export interface LiquidCauses {
  readonly warmthK: number;
  readonly localWarmthK: number;
  readonly pressurePa: number;
  readonly waterShare: number;
  readonly saltGKg: number;
  readonly gases?: Gases;
  readonly hazeKind?: string;
  readonly geothermalHeatWm2: number;
  readonly override?: LiquidRecord;
}

// source: basalt solidus 1400 K (src/engine/simulate/worlds/grown.ts MELTS), Titan methane liquid span ~85-135 K under CH4/N2 air
export function chooseWorldLiquid(causes: LiquidCauses): LiquidRecord | null {
  if (causes.override) return causes.override;
  if (Math.max(causes.localWarmthK, causes.warmthK) >= solvents.rock.melt) return LIQUID_RECORDS.lava;
  const methaneShare = causes.gases?.ch4 ?? 0;
  const hasTarHaze = causes.hazeKind === 'tar';
  if (causes.pressurePa >= LIQUID_RECORDS.methane.triplePressurePa && (methaneShare >= 0.005 || hasTarHaze)) {
    const methaneBoil = boilingWarmthK(LIQUID_RECORDS.methane, causes.pressurePa);
    if (causes.localWarmthK >= 82 && causes.localWarmthK < methaneBoil + 8) {
      return LIQUID_RECORDS.methane;
    }
  }
  if (causes.waterShare <= 0) return null;
  const base = causes.saltGKg >= 80 ? LIQUID_RECORDS.brine : LIQUID_RECORDS.water;
  const canHoldVapor = causes.pressurePa >= base.triplePressurePa;
  const underIceShell = !canHoldVapor && causes.warmthK < 250 && causes.geothermalHeatWm2 >= 0.015;
  if (!canHoldVapor && !underIceShell) return null;
  if (canHoldVapor && causes.warmthK >= boilingWarmthK(base, causes.pressurePa)) return null;
  return base;
}
