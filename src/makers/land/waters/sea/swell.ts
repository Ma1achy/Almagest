import { eastNorthAt } from '../compass';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { clamp, smooth } from '../../terrain/noise';
import type { LiquidRecord } from '../liquids';
import type { SwellTrain } from '../light/spectrum';

export interface WindBelt { readonly from: Vector3; readonly windMS: number }

const PLACES = 192;

export function windBelts(windAt: (d: Vector3) => readonly [eastMS: number, northMS: number]): readonly WindBelt[] {
  const best: (WindBelt | undefined)[] = [undefined, undefined];
  for (let i = 0; i < PLACES; i++) {
    const z = 1 - (2 * i + 1) / PLACES, lon = i * 2.399963229728653, r = Math.sqrt(Math.max(0, 1 - z * z));
    const from: Vector3 = [r * Math.cos(lon), r * Math.sin(lon), z];
    const windMS = Math.hypot(...windAt(from)), half = z > 0 ? 0 : 1;
    if (!best[half] || windMS > best[half]!.windMS) best[half] = { from, windMS };
  }
  return best.filter(b => b !== undefined);
}

function awayRad(from: Vector3, dir: Vector3): number {
  const [east, north] = eastNorthAt(dir);
  const e = -(from[0] * east[0] + from[1] * east[1] + from[2] * east[2]), n = -(from[0] * north[0] + from[1] * north[1] + from[2] * north[2]);
  return Math.atan2(n, e);
}

export function swellExposure(waterShare: number, inlandShare: number, airDensityKgM3: number, liquid: LiquidRecord): number {
  if (waterShare < 0.08 || airDensityKgM3 < 0.02 || liquid.kind === 'lava') return 0;
  return (1 - smooth(0.35, 0.9, inlandShare)) * smooth(0.05, 0.45, waterShare);
}

export const MOST_TRAIN_M = 7.5, LONGEST_TRAIN_M = 480, LEAST_OPEN = 0.02;
// source: Pierson and Moskowitz 1964: the peak of a full sea turns at 0.877 g / U, so it is 2 pi U^2 / (0.877^2 g) long; a swell that has run far keeps about 0.011 U^2 / g of height.
export function swellTrain(
  dir: Vector3, belt: WindBelt, index: number, open: number,
  gravityMS2: number, airDensityKgM3: number, liquid: LiquidRecord,
): SwellTrain {
  const g = Math.max(gravityMS2, 0.2);
  const push = Math.sqrt((airDensityKgM3 / 1.22) * (1025 / Math.max(liquid.baseDensityKgM3, 100)));
  const u = belt.windMS * push;
  return {
    sourceId: index,
    significantHeightM: open * clamp(0.011 * u * u / g, 0, MOST_TRAIN_M),
    wavelengthM: clamp(2 * Math.PI * u * u / (0.877 ** 2 * g), 25, LONGEST_TRAIN_M),
    directionRad: awayRad(belt.from, dir),
    directionalSpreadRad: 0.24 + 0.04 * index,
    spectralWidth: 0.16 + 0.02 * index,
  };
}

export function swellsAt(dir: Vector3, belts: readonly WindBelt[], waterShare: number, inlandShare: number, gravityMS2: number, airDensityKgM3: number, liquid: LiquidRecord): SwellTrain[] {
  const open = swellExposure(waterShare, inlandShare, airDensityKgM3, liquid);
  if (open <= LEAST_OPEN) return [];
  return belts.map((belt, index) => swellTrain(dir, belt, index, open, gravityMS2, airDensityKgM3, liquid))
    .filter(s => s.significantHeightM > 1e-3);
}
