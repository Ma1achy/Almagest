import { childOf, draw } from '../../../core/random/chain';
import type { MediaUse } from './habitat/media';

export interface Quantity {
  readonly value: number;
  readonly unit: string;
  readonly range: readonly [min: number, max: number];
}

export interface Tolerance {
  readonly min: number;
  readonly optLo: number;
  readonly optHi: number;
  readonly max: number;
  readonly unit: string;
}

export interface PartRecord {
  readonly name: string;
  readonly kind: string;
  readonly quantities: Readonly<Record<string, Quantity>>;
  readonly tags: readonly string[];
}

export type Role = 'producer' | 'eater' | 'hunter' | 'decomposer';
interface Gut { readonly plants: number; readonly flesh: number; readonly dead: number }
export const GUTS: Readonly<Record<Role, Gut>> = {
  producer: { plants: 0, flesh: 0, dead: 0 },
  eater: { plants: 0.9, flesh: 0.05, dead: 0.05 },
  hunter: { plants: 0, flesh: 0.85, dead: 0.15 },
  decomposer: { plants: 0, flesh: 0, dead: 1 },
};
export type LifeStage = 'lifeless' | 'slime' | 'reef' | 'forest' | 'complex';
export type SpeciesOrigin = 'ordinary' | 'earth' | 'earth-changed' | 'imagined';

export type BaseSource =
  | 'earth-flora'
  | 'earth-fauna'
  | 'earth-fungi'
  | 'earth-reef'
  | 'earth-small'
  | 'alien-plan'
  | 'alien-sea'
  | 'alien-wild'
  | 'generated';

interface BaseDesignRef {
  readonly source: BaseSource;
  readonly originalName: string;
  readonly diverged: boolean;
}

export interface SpeciesNeeds {
  readonly warmthC: Tolerance;
  readonly coldestMonthC: Tolerance;
  readonly warmestMonthC: Tolerance;
  readonly rainMmYr: Tolerance;
  readonly lightShare: Tolerance;
  readonly soilShare: Tolerance;
  readonly saltPpt: Tolerance;
  readonly depthM: Tolerance;
  readonly gravityMS2: Tolerance;
  readonly pressurePa: Tolerance;
  readonly oxygenShare: Tolerance;
}

export type NeedAxis = keyof SpeciesNeeds;

interface Dispersal {
  readonly seaCross: number;
  readonly mountainCross: number;
  readonly rangeKm: number;
}

export interface SpeciesWays {
  readonly locomotion: string;
  readonly diet: string;
  readonly activity: 'day' | 'night' | 'twilight' | 'always';
  readonly social: 'solitary' | 'pair' | 'group' | 'herd' | 'school' | 'colony';
  readonly shelter: string;
  readonly seasonal: 'evergreen' | 'deciduous' | 'dormant' | 'migratory' | 'active';
}

export interface SpeciesBody {
  readonly massKg: Quantity;
  readonly heightM: Quantity;
  readonly lengthM: Quantity;
  readonly canopyRadiusM: Quantity;
  readonly metabolicW: Quantity;
  readonly speedMS: Quantity;
  readonly groupSize: Quantity;
  readonly homeRangeM2: Quantity;
  readonly lai: Quantity;
  readonly generationYr: Quantity;
}

export interface SpeciesRecord {
  readonly id: string;
  readonly seed: number;
  readonly name: string;
  readonly latin?: string;
  readonly origin: SpeciesOrigin;
  readonly baseDesign: BaseDesignRef;
  readonly role: Role;
  readonly trophicLevel: number;
  readonly media: MediaUse;
  readonly byTheFloor?: true;
  readonly gut: Gut;
  readonly cladeId: string;
  readonly parentId: string | null;
  readonly divergedGyr: number;
  readonly extinctGyr: number | null;
  readonly minEra: LifeStage;
  readonly regionHome: number;
  readonly dispersal: Dispersal;
  readonly needs: SpeciesNeeds;
  readonly body: SpeciesBody;
  readonly coat: PartRecord;
  readonly parts: readonly PartRecord[];
  readonly ways: SpeciesWays;
  readonly causes: readonly string[];
}

export const quantity = (value: number, unit: string, min: number, max: number): Quantity => ({
  value: Math.min(max, Math.max(min, value)),
  unit,
  range: [min, max],
});

export const tolerance = (min: number, optLo: number, optHi: number, max: number, unit: string): Tolerance => ({
  min,
  optLo: Math.max(min, optLo),
  optHi: Math.min(max, Math.max(optLo, optHi)),
  max: Math.max(optHi, max),
  unit,
});

export function withinTolerance(t: Tolerance, x: number): number {
  if (!Number.isFinite(x) || x < t.min || x > t.max) return 0;
  if (x < t.optLo) {
    if (x === t.min) return 0;
    const u = (x - t.min) / (t.optLo - t.min);
    return u * u * (3 - 2 * u);
  }
  if (x > t.optHi) {
    if (x === t.max) return 0;
    const u = (t.max - x) / (t.max - t.optHi);
    return u * u * (3 - 2 * u);
  }
  return 1;
}

const clampRange = (q: Quantity, next: number): Quantity => ({
  ...q,
  value: Math.min(q.range[1], Math.max(q.range[0], next)),
});

const shiftTol = (t: Tolerance, delta: number, scale = 1): Tolerance => {
  const mid = 0.5 * (t.optLo + t.optHi) + delta;
  const halfOpt = 0.5 * (t.optHi - t.optLo) * scale;
  const loPad = (t.optLo - t.min) * scale;
  const hiPad = (t.max - t.optHi) * scale;
  return tolerance(mid - halfOpt - loPad, mid - halfOpt, mid + halfOpt, mid + halfOpt + hiPad, t.unit);
};

export function varySpecies(
  base: SpeciesRecord,
  seed: number,
  name: string,
  opts: {
    id?: string;
    cladeId?: string;
    regionHome?: number;
    divergedGyr?: number;
    origin?: SpeciesOrigin;
    sizeScale?: number;
    tempShiftC?: number;
    rainScale?: number;
    gravityMS2?: number;
    cause?: string;
  } = {},
): SpeciesRecord {
  const s = childOf(seed, 'species', 1);
  const u = (key: string) => draw(s, `vary.${key}`);
  const sizeScale = opts.sizeScale ?? Math.exp(0.28 * (2 * u('size') - 1));
  const tempShift = opts.tempShiftC ?? 4 * (2 * u('temp') - 1);
  const rainScale = opts.rainScale ?? Math.exp(0.22 * (2 * u('rain') - 1));
  const gravFactor = opts.gravityMS2 ? Math.pow(9.81 / Math.max(0.5, opts.gravityMS2), 0.35) : 1;
  const massScale = sizeScale ** 3;
  const heightScale = sizeScale * gravFactor;
  const metaScale = massScale ** 0.75;

  const body: SpeciesBody = {
    massKg: clampRange(base.body.massKg, base.body.massKg.value * massScale),
    heightM: clampRange(base.body.heightM, base.body.heightM.value * heightScale),
    lengthM: clampRange(base.body.lengthM, base.body.lengthM.value * sizeScale),
    canopyRadiusM: clampRange(base.body.canopyRadiusM, base.body.canopyRadiusM.value * sizeScale),
    metabolicW: clampRange(base.body.metabolicW, base.body.metabolicW.value * metaScale),
    speedMS: clampRange(base.body.speedMS, base.body.speedMS.value * Math.sqrt(Math.max(0.2, heightScale))),
    groupSize: clampRange(base.body.groupSize, base.body.groupSize.value * (0.8 + 0.4 * u('group'))),
    homeRangeM2: clampRange(base.body.homeRangeM2, base.body.homeRangeM2.value * massScale),
    lai: clampRange(base.body.lai, base.body.lai.value * (0.85 + 0.3 * u('lai'))),
    generationYr: clampRange(base.body.generationYr, base.body.generationYr.value * massScale ** 0.25),
  };

  const needs: SpeciesNeeds = {
    ...base.needs,
    warmthC: shiftTol(base.needs.warmthC, tempShift, 1),
    coldestMonthC: shiftTol(base.needs.coldestMonthC, tempShift, 1),
    warmestMonthC: shiftTol(base.needs.warmestMonthC, tempShift, 1),
    rainMmYr: tolerance(
      Math.max(0, base.needs.rainMmYr.min * rainScale),
      Math.max(0, base.needs.rainMmYr.optLo * rainScale),
      Math.max(0, base.needs.rainMmYr.optHi * rainScale),
      Math.max(1, base.needs.rainMmYr.max * rainScale),
      base.needs.rainMmYr.unit,
    ),
    gravityMS2: opts.gravityMS2
      ? tolerance(opts.gravityMS2 * 0.45, opts.gravityMS2 * 0.75, opts.gravityMS2 * 1.35, opts.gravityMS2 * 2.0, 'm/s2')
      : base.needs.gravityMS2,
  };

  const coatQuantities: Record<string, Quantity> = {};
  for (const [k, q] of Object.entries(base.coat.quantities)) {
    const safeKey = k.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    coatQuantities[k] = clampRange(q, q.value * (0.88 + 0.24 * u(`coat-${safeKey}`)));
  }

  return {
    ...base,
    id: opts.id ?? `${base.id}.v${s >>> 0}`,
    seed: s,
    name,
    origin: opts.origin ?? (base.origin === 'earth' ? 'earth-changed' : base.origin),
    baseDesign: { ...base.baseDesign, diverged: true },
    cladeId: opts.cladeId ?? base.cladeId,
    parentId: base.id,
    divergedGyr: opts.divergedGyr ?? base.divergedGyr,
    regionHome: opts.regionHome ?? base.regionHome,
    needs,
    body,
    coat: { ...base.coat, quantities: coatQuantities },
    causes: opts.cause ? [...base.causes, opts.cause] : base.causes,
  };
}
