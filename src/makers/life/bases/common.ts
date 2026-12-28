import { alike, shares, type MediaUse } from '../habitat/media';
import { quantity, tolerance, type PartRecord } from '../record';

export const AT_HOME = {
  land: alike({ land: 1 }),
  sea: alike({ water: 1 }),
  shore: alike({ land: 1, water: 1 }),
  air: { feeds: shares({ air: 0.8, land: 0.2 }), rests: shares({ land: 1 }), breeds: shares({ land: 1 }), young: shares({ land: 1 }) },
  pond: { feeds: shares({ land: 0.7, water: 0.3 }), rests: shares({ land: 0.6, water: 0.4 }), breeds: shares({ water: 1 }), young: shares({ water: 1 }) },
  soil: alike({ land: 0.6, burrow: 0.4 }),
  den: { feeds: shares({ land: 1 }), rests: shares({ land: 0.4, burrow: 0.6 }), breeds: shares({ burrow: 1 }), young: shares({ burrow: 0.7, land: 0.3 }) },
  boughs: { feeds: shares({ land: 0.8, climb: 0.2 }), rests: shares({ land: 0.5, climb: 0.5 }), breeds: shares({ land: 1 }), young: shares({ land: 1 }) },
} satisfies Record<string, MediaUse>;

export const EARTH_GRAVITY = tolerance(3.5, 7.5, 13.5, 22, 'm/s2');
export const EARTH_PRESSURE = tolerance(25_000, 70_000, 220_000, 600_000, 'Pa');
export const EARTH_OXYGEN = tolerance(0.05, 0.14, 0.30, 0.42, 'share');
export const LOW_OXYGEN = tolerance(0, 0, 0.35, 0.50, 'share');
export const LAND_DEPTH = tolerance(0, 0, 3800, 5800, 'm');
export const FRESH_SALT = tolerance(0, 0, 3, 8, 'g/kg');
export const SALT_TOLERANT = tolerance(0, 0, 36, 48, 'g/kg');
export const MARINE_SALT = tolerance(18, 30, 40, 52, 'g/kg');

export function rainFromWet(T: number, wet: number, dw: number) {
  const denom = Math.max(T, -8) + 10;
  const toRain = (w: number) => Math.max(0, Math.min(9000, Math.max(0, w) * 60 * denom));
  const lo = toRain(Math.max(0.01, wet - 2.1 * dw));
  const optLo = toRain(Math.max(0.03, wet - 0.85 * dw));
  const optHi = toRain(Math.min(1.15, wet + 0.85 * dw));
  const hi = Math.max(optHi + 300, toRain(Math.min(1.45, wet + 2.2 * dw)));
  return tolerance(lo, optLo, optHi, hi, 'mm/yr');
}

export function makeCoat(
  name: string,
  kind: string,
  thicknessMm: number,
  albedo: readonly [number, number, number],
  tags: readonly string[],
): PartRecord {
  return {
    name,
    kind,
    quantities: {
      thicknessMm: quantity(thicknessMm, 'mm', 0.05, 120),
      reflectR: quantity(albedo[0], 'share', 0.01, 0.95),
      reflectG: quantity(albedo[1], 'share', 0.01, 0.95),
      reflectB: quantity(albedo[2], 'share', 0.01, 0.95),
    },
    tags,
  };
}

export function makeBodyFromParams(p: {
  massKg: number;
  heightM: number;
  lengthM: number;
  canopyRadiusM: number;
  speedMS: number;
  groupSize: number;
  lai: number;
  generationYr: number;
  ectotherm?: boolean;
}) {
  // source: Kleiber 1932 basal metabolic scaling; endotherm ~3.4 W/kg^0.75, ectotherm/plant ~0.35 W/kg^0.75
  const k = p.ectotherm ? 0.35 : 3.4;
  const metabolicW = Math.max(1e-4, k * Math.max(1e-4, p.massKg) ** 0.75);
  const homeRangeM2 = p.speedMS > 0
    ? Math.max(10, 450 * Math.max(0.01, p.massKg) ** 1.05)
    : Math.max(0.05, Math.PI * p.canopyRadiusM * p.canopyRadiusM);
  return {
    massKg: quantity(p.massKg, 'kg', 1e-6, 2e5),
    heightM: quantity(p.heightM, 'm', 0.002, 140),
    lengthM: quantity(p.lengthM, 'm', 0.002, 140),
    canopyRadiusM: quantity(p.canopyRadiusM, 'm', 0.005, 45),
    metabolicW: quantity(metabolicW, 'W', 1e-6, 5e4),
    speedMS: quantity(p.speedMS, 'm/s', 0, 45),
    groupSize: quantity(p.groupSize, 'individuals', 1, 2000),
    homeRangeM2: quantity(homeRangeM2, 'm2', 0.01, 1e9),
    lai: quantity(p.lai, 'm2/m2', 0, 12),
    generationYr: quantity(p.generationYr, 'yr', 0.01, 500),
  };
}
