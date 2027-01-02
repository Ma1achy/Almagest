import { boilingK, LIQUID_RECORDS, solvents, type LiquidRecord } from '../../../core/physics/matter/solvents';
import type { Gases } from '../../../universe/systems/air/sea';

export { LIQUID_RECORDS, type LiquidKind, type LiquidRecord, type OpticalBase } from '../../../core/physics/matter/solvents';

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

const holdsMethane = ({ pressurePa, gases, hazeKind }: Pick<LiquidCauses, 'pressurePa' | 'gases' | 'hazeKind'>) =>
  pressurePa >= LIQUID_RECORDS.methane.triplePressurePa && ((gases?.ch4 ?? 0) >= 0.005 || hazeKind === 'tar');

// source: a ball without air that always turns one face to its star has .4 of its hottest warmth in the mean, for the fourth root of the height of the star has a mean of .8 over the lit half
const HOTTEST = 1 / .4;
// source: OURS, true only where chooseWorldLiquid finds no liquid at any place, however warm
export const holdsNoLiquid = (causes: Pick<LiquidCauses, 'warmthK' | 'pressurePa' | 'waterShare' | 'gases' | 'hazeKind' | 'override'>): boolean =>
  !causes.override && causes.waterShare <= 0 && !holdsMethane(causes) && HOTTEST * causes.warmthK < solvents.rock.melt;

// source: basalt solidus 1400 K (src/engine/simulate/worlds/grown.ts MELTS), Titan methane liquid span ~85-135 K under CH4/N2 air
export function chooseWorldLiquid(causes: LiquidCauses): LiquidRecord | null {
  if (causes.override) return causes.override;
  if (Math.max(causes.localWarmthK, causes.warmthK) >= solvents.rock.melt) return LIQUID_RECORDS.lava;
  if (holdsMethane(causes)) {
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
