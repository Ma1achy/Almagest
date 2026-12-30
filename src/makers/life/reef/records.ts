// source: legacy reef-life/coral.ts, soft.ts, weed.ts, deep.ts, other.ts; Kaandorp et al. 2005; Wallace et al. 2012; Budd et al. 2012; Hurd & Pilditch 2011; Infantes et al. 2012; Gaill et al. 1997
import { childOf } from '../../../core/random/chain';
import type { Degrees, Kelvin, Metres, MetresPerSecond2, UnitInterval } from '../../../core/units';
import { Rand } from '../flora/growth/kit';
import { PIG, type FluoKey, type PigmentKey, type Spec, harvestPigment, plus, times } from './stuff';

export type CoralForm = 'bush' | 'table' | 'mound' | 'brain' | 'stars' | 'plate' | 'pillar' | 'disc' | 'crowns';
export type CupKind = 'tube' | 'ring' | 'pit' | 'wart' | 'crown';
export type CoverGroup = 'coral' | 'weed' | 'other';
export type BenthicGuild = 'stony-coral' | 'soft-coral' | 'sponge' | 'invert' | 'weed';

export interface HueRecord {
  readonly algae?: number;
  readonly host?: PigmentKey;
  readonly customHostPigment?: Spec;
  readonly all?: number;
  readonly tip?: number;
  readonly fluo?: FluoKey;
  readonly glow?: UnitInterval;
  readonly pale?: UnitInterval;
}

export interface CupRecord {
  readonly kind: CupKind;
  readonly widthM: Metres;
  readonly gapM: Metres;
  readonly lift?: number;
}

export interface ValleyRecord {
  readonly widthM: Metres;
  readonly heightRatio: number;
  readonly septaPerCm: number;
}

export interface NicheRecord {
  readonly light: UnitInterval;
  readonly lightSpreadLn: number;
  readonly flow: UnitInterval;
  readonly flowSpread: number;
  readonly steep: UnitInterval;
  readonly thermalWindowC: readonly [minC: number, optLoC: number, optHiC: number, maxC: number];
  readonly minSalinityGKg: number;
  readonly requiresCalcite: boolean;
}

export interface PlacementTraits {
  readonly coverGroup: CoverGroup;
  readonly footprintFactor: number;
  readonly neighbourFootprintFactor: number;
  readonly underCanopyMaxM?: Metres;
  readonly underCanopyFootprintFactor?: number;
  readonly sandAffinity: UnitInterval;
  readonly flatGrowth: boolean;
  readonly normalAlignment: UnitInterval;
  readonly currentFacing: boolean;
  readonly limpness: UnitInterval;
  readonly bleachResistance: UnitInterval;
  readonly symbiotic: boolean;
}

export interface CoralRecord {
  readonly name: string;
  readonly baseDesignId?: string;
  readonly imagined?: boolean;
  readonly latin: string;
  readonly guild: 'stony-coral';
  readonly form: CoralForm;
  readonly sizeM: readonly [typicalM: Metres, maxM: Metres];
  readonly tallRatio: number;
  readonly tipM?: Metres;
  readonly thickM?: Metres;
  readonly gapM?: Metres;
  readonly forkDeg?: Degrees;
  readonly upPull?: number;
  readonly outPull?: number;
  readonly wander?: number;
  readonly startBranches?: number;
  readonly cup?: CupRecord;
  readonly valley?: ValleyRecord;
  readonly lumps?: number;
  readonly plateWaviness?: number;
  readonly crownProfile?: 'torch' | 'sun';
  readonly hues: readonly HueRecord[];
  readonly niche: NicheRecord;
  readonly share: number;
  readonly traits: PlacementTraits;
}

export type BenthicBodyPlan =
  | {
      readonly kind: 'fan';
      readonly pigment: Spec;
      readonly pigmentAmount: number;
      readonly gapM: Metres;
      readonly anastomose: boolean;
      readonly polypColour: readonly [number, number, number] | null;
      readonly thicknessScale: number;
    }
  | { readonly kind: 'whips' }
  | { readonly kind: 'leather' }
  | { readonly kind: 'soft-tree' }
  | {
      readonly kind: 'sponge';
      readonly spongeForm: 'tubes' | 'barrel' | 'fingers' | 'lump';
      readonly p1: Spec;
      readonly p2: Spec;
      readonly amounts: readonly (readonly [number, number])[];
    }
  | { readonly kind: 'anemone' }
  | { readonly kind: 'giant-clam' }
  | { readonly kind: 'urchin' }
  | { readonly kind: 'starfish' }
  | { readonly kind: 'feather-star' }
  | { readonly kind: 'sea-cucumber' }
  | { readonly kind: 'fan-worms' }
  | { readonly kind: 'snails' }
  | { readonly kind: 'halimeda' }
  | {
      readonly kind: 'bushy-weed';
      readonly pigment: Spec;
      readonly amount: number;
      readonly bladeLengthM: Metres;
      readonly bladeWidthM: Metres;
      readonly ruffle: number;
      readonly thin: UnitInterval;
      readonly forks: number;
      readonly hasFloats: boolean;
    };

export interface BenthicRecord {
  readonly name: string;
  readonly baseDesignId?: string;
  readonly imagined?: boolean;
  readonly latin: string;
  readonly guild: Exclude<BenthicGuild, 'stony-coral'>;
  readonly sizeM: readonly [typicalM: Metres, maxM: Metres];
  readonly body: BenthicBodyPlan;
  readonly niche: NicheRecord;
  readonly share: number;
  readonly traits: PlacementTraits;
}

export type ReefOrganismRecord = CoralRecord | BenthicRecord;

export interface KelpRecord {
  readonly name: string;
  readonly latin: string;
  readonly depthRangeM: readonly [minM: Metres, maxM: Metres];
  readonly thermalWindowC: readonly [minC: number, optLoC: number, optHiC: number, maxC: number];
  readonly stipeCountRange: readonly [min: number, max: number];
  readonly spacingM: Metres;
  readonly limpness: UnitInterval;
}

export interface SeagrassRecord {
  readonly name: string;
  readonly latin: string;
  readonly depthRangeM: readonly [minM: Metres, maxM: Metres];
  readonly thermalWindowC: readonly [minC: number, optLoC: number, optHiC: number, maxC: number];
  readonly shootsPerM2: number;
  readonly bladeHeightM: Metres;
  readonly tuftSpacingM: Metres;
  readonly limpness: UnitInterval;
}

export interface VentCommunityRecord {
  readonly name: string;
  readonly minDepthM: Metres;
  readonly minVentStrength: UnitInterval;
  readonly chimneyHeightRangeM: readonly [minM: Metres, maxM: Metres];
  readonly tubeWormHeightRangeM: readonly [minM: Metres, maxM: Metres];
  readonly smokePlumeHeightM: Metres;
}

export interface DrifterRecord {
  readonly name: 'comb' | 'chain' | 'spark' | 'jelly';
  readonly latin: string;
  readonly minDepthM: Metres;
  readonly sizeM: Metres;
  readonly glowPeakNm: number;
  readonly glowPowerW: number;
}

const WARM_CORAL_THERMAL: readonly [number, number, number, number] = [17, 22, 29.5, 34.5];
const COOL_HARDY_THERMAL: readonly [number, number, number, number] = [4, 10, 29, 35];
// source: Laverick et al. 2020 mesophotic tropical reef transition (16-28 C; excludes cold temperate kelp forests)
const DEEP_CORAL_THERMAL: readonly [number, number, number, number] = [15.5, 19, 28.5, 34];

const BROWN_HUE: HueRecord = { algae: 1, pale: 0.6 };
const TAN_HUE: HueRecord = { algae: 0.72, host: 'yellow', all: 0.12, pale: 0.6 };
const OLIVE_HUE: HueRecord = { algae: 0.95, host: 'yellow', all: 0.35, fluo: 'green', glow: 0.5, pale: 0.4 };

const coralTraits = (overrides: Partial<PlacementTraits> = {}): PlacementTraits => ({
  coverGroup: 'coral',
  footprintFactor: 0.48,
  neighbourFootprintFactor: 0.46,
  sandAffinity: 0.008,
  flatGrowth: false,
  normalAlignment: 0.55,
  currentFacing: false,
  limpness: 0,
  bleachResistance: 0.08,
  symbiotic: true,
  ...overrides,
});

const benthicTraits = (overrides: Partial<PlacementTraits> = {}): PlacementTraits => ({
  coverGroup: 'other',
  footprintFactor: 0.48,
  neighbourFootprintFactor: 0.46,
  sandAffinity: 0.008,
  flatGrowth: false,
  normalAlignment: 0.55,
  currentFacing: false,
  limpness: 0,
  bleachResistance: 0.85,
  symbiotic: false,
  ...overrides,
});

const coralNiche = (
  light: number,
  lightSpreadLn: number,
  flow: number,
  flowSpread: number,
  steep: number,
  thermalWindowC = WARM_CORAL_THERMAL,
): NicheRecord => ({
  light,
  lightSpreadLn,
  flow,
  flowSpread,
  steep,
  thermalWindowC,
  minSalinityGKg: 24,
  requiresCalcite: true,
});

const softNiche = (
  light: number,
  lightSpreadLn: number,
  flow: number,
  flowSpread: number,
  steep: number,
  thermalWindowC = COOL_HARDY_THERMAL,
  requiresCalcite = false,
): NicheRecord => ({
  light,
  lightSpreadLn,
  flow,
  flowSpread,
  steep,
  thermalWindowC,
  minSalinityGKg: 18,
  requiresCalcite,
});

// source: legacy reef-life/coral.ts 19 stony coral designs (Wallace et al. 2012, Budd et al. 2012, Kaandorp et al. 2005)
export const CORAL_RECORDS: readonly CoralRecord[] = [
  {
    name: 'staghorn',
    latin: 'Acropora, open bushes',
    guild: 'stony-coral',
    form: 'bush',
    sizeM: [0.55, 1.4],
    tallRatio: 0.62,
    tipM: 0.0042,
    thickM: 0.030,
    gapM: 0.058,
    forkDeg: 52,
    upPull: 0.10,
    outPull: 0.05,
    wander: 0.10,
    startBranches: 9,
    cup: { kind: 'tube', widthM: 0.0021, gapM: 0.0042, lift: 1.1 },
    hues: [
      { algae: 0.8, pale: 0.9 },
      { algae: 0.62, host: 'violet', tip: 0.74, all: 0.09, pale: 0.8 },
      TAN_HUE,
      { algae: 0.75, host: 'violet', all: 0.43, tip: 0.68, pale: 0.4 },
    ],
    niche: coralNiche(0.45, 0.7, 0.35, 0.25, 0.15),
    share: 1.0,
    traits: coralTraits({ bleachResistance: 0.02 }),
  },
  {
    name: 'corymb',
    latin: 'Acropora, low domes of fingers',
    guild: 'stony-coral',
    form: 'bush',
    sizeM: [0.26, 0.5],
    tallRatio: 0.48,
    tipM: 0.0046,
    thickM: 0.020,
    gapM: 0.021,
    forkDeg: 38,
    upPull: 0.42,
    outPull: 0.24,
    wander: 0.05,
    startBranches: 12,
    cup: { kind: 'tube', widthM: 0.0021, gapM: 0.0036, lift: 0.9 },
    hues: [
      { algae: 0.55, host: 'violet', all: 0.31, tip: 0.87, pale: 0.5 },
      { algae: 0.6, host: 'rose', all: 0.35, tip: 0.60, pale: 0.6 },
      { algae: 0.7, host: 'yellow', all: 0.23, fluo: 'green', glow: 0.8, pale: 0.7 },
      BROWN_HUE,
    ],
    niche: coralNiche(0.65, 0.55, 0.65, 0.28, 0.15),
    share: 1.3,
    traits: coralTraits({ bleachResistance: 0.04 }),
  },
  {
    name: 'fingers',
    latin: 'Acropora, thick fingers of the crest',
    guild: 'stony-coral',
    form: 'bush',
    sizeM: [0.24, 0.45],
    tallRatio: 0.42,
    tipM: 0.0085,
    thickM: 0.030,
    gapM: 0.031,
    forkDeg: 30,
    upPull: 0.5,
    outPull: 0.25,
    wander: 0.04,
    startBranches: 12,
    cup: { kind: 'tube', widthM: 0.0024, gapM: 0.0038, lift: 0.55 },
    hues: [
      { algae: 0.5, host: 'rose', all: 0.17, tip: 0.48, pale: 0.7 },
      { algae: 0.6, host: 'violet', all: 0.25, tip: 0.62, pale: 0.5 },
      { algae: 0.6, host: 'yellow', all: 0.18, pale: 0.8 },
    ],
    niche: coralNiche(0.85, 0.35, 0.9, 0.22, 0.1),
    share: 1.4,
    traits: coralTraits({ bleachResistance: 0.06 }),
  },
  {
    name: 'table',
    latin: 'Acropora, tables',
    guild: 'stony-coral',
    form: 'table',
    sizeM: [0.9, 2.2],
    tallRatio: 0.27,
    tipM: 0.0045,
    thickM: 0.030,
    gapM: 0.028,
    forkDeg: 44,
    upPull: 0,
    outPull: 0.35,
    wander: 0.08,
    startBranches: 11,
    cup: { kind: 'tube', widthM: 0.0017, gapM: 0.003, lift: 1 },
    hues: [
      { algae: 0.75, pale: 0.6 },
      { algae: 0.62, host: 'yellow', all: 0.18, fluo: 'green', glow: 0.4, pale: 0.6 },
      { algae: 0.6, host: 'violet', all: 0.15, tip: 0.43, pale: 0.7 },
    ],
    niche: coralNiche(0.55, 0.45, 0.55, 0.25, 0.35),
    share: 1.1,
    traits: coralTraits({
      flatGrowth: true,
      normalAlignment: 0.12,
      underCanopyMaxM: 0.26,
      underCanopyFootprintFactor: 0.16,
      bleachResistance: 0.04,
    }),
  },
  {
    name: 'cauliflower',
    latin: 'Pocillopora',
    guild: 'stony-coral',
    form: 'bush',
    sizeM: [0.22, 0.42],
    tallRatio: 0.66,
    tipM: 0.0085,
    thickM: 0.030,
    gapM: 0.027,
    forkDeg: 46,
    upPull: 0.20,
    outPull: 0.30,
    wander: 0.09,
    startBranches: 12,
    cup: { kind: 'wart', widthM: 0.0044, gapM: 0.0052 },
    hues: [
      { algae: 0.7, host: 'rose', all: 0.45, tip: 0.48, pale: 0.4 },
      { algae: 0.95, pale: 0.5 },
      { algae: 0.75, host: 'yellow', all: 0.16, fluo: 'green', glow: 0.4, pale: 0.4 },
    ],
    niche: coralNiche(0.6, 0.7, 0.75, 0.3, 0.3),
    share: 1.1,
    traits: coralTraits({ bleachResistance: 0.08 }),
  },
  {
    name: 'needle',
    latin: 'Seriatopora',
    guild: 'stony-coral',
    form: 'bush',
    sizeM: [0.2, 0.36],
    tallRatio: 0.62,
    tipM: 0.0011,
    thickM: 0.013,
    gapM: 0.0135,
    forkDeg: 62,
    upPull: 0.05,
    outPull: 0.2,
    wander: 0.08,
    startBranches: 14,
    cup: { kind: 'pit', widthM: 0.0011, gapM: 0.0021 },
    hues: [
      { algae: 0.5, host: 'rose', all: 0.50, pale: 0.5 },
      { algae: 0.6, host: 'yellow', all: 0.18, pale: 0.5 },
    ],
    niche: coralNiche(0.35, 0.6, 0.25, 0.2, 0.2),
    share: 0.7,
    traits: coralTraits({ bleachResistance: 0.04 }),
  },
  {
    name: 'hood',
    latin: 'Stylophora',
    guild: 'stony-coral',
    form: 'bush',
    sizeM: [0.2, 0.34],
    tallRatio: 0.6,
    tipM: 0.0078,
    thickM: 0.022,
    gapM: 0.024,
    forkDeg: 50,
    upPull: 0.18,
    outPull: 0.28,
    wander: 0.06,
    startBranches: 10,
    cup: { kind: 'pit', widthM: 0.0014, gapM: 0.0023 },
    hues: [
      { algae: 0.6, host: 'rose', all: 0.40, pale: 0.5 },
      { algae: 0.75, pale: 0.8 },
      { algae: 0.6, host: 'violet', all: 0.37, tip: 0.50 },
    ],
    niche: coralNiche(0.55, 0.8, 0.55, 0.35, 0.35),
    share: 0.8,
    traits: coralTraits({ bleachResistance: 0.06 }),
  },
  {
    name: 'finger-porites',
    latin: 'Porites, fingers',
    guild: 'stony-coral',
    form: 'bush',
    sizeM: [0.4, 1.1],
    tallRatio: 0.55,
    tipM: 0.0095,
    thickM: 0.022,
    gapM: 0.034,
    forkDeg: 36,
    upPull: 0.25,
    outPull: 0.12,
    wander: 0.08,
    startBranches: 14,
    cup: { kind: 'pit', widthM: 0.0014, gapM: 0.0016 },
    hues: [
      { algae: 0.7, host: 'yellow', all: 0.20, pale: 0.6 },
      { algae: 0.85, pale: 0.6 },
    ],
    niche: coralNiche(0.55, 0.6, 0.25, 0.25, 0.1),
    share: 0.8,
    traits: coralTraits({ sandAffinity: 0.08, bleachResistance: 0.22 }),
  },
  {
    name: 'boulder',
    latin: 'Porites, great domes',
    guild: 'stony-coral',
    form: 'mound',
    sizeM: [0.7, 3.2],
    tallRatio: 0.62,
    lumps: 0.33,
    cup: { kind: 'pit', widthM: 0.0013, gapM: 0.0015 },
    hues: [
      { algae: 0.82, host: 'yellow', all: 0.05 },
      { algae: 0.95 },
      { algae: 0.72, host: 'violet', all: 0.2 },
      { algae: 0.85, host: 'yellow', all: 0.12 },
    ],
    niche: coralNiche(0.5, 0.8, 0.4, 0.35, 0.15),
    share: 1.1,
    traits: coralTraits({ bleachResistance: 0.35 }),
  },
  {
    name: 'star',
    latin: 'Orbicella and Astreopora',
    guild: 'stony-coral',
    form: 'stars',
    sizeM: [0.32, 1.1],
    tallRatio: 0.6,
    lumps: 0.16,
    cup: { kind: 'ring', widthM: 0.0052, gapM: 0.0068 },
    hues: [OLIVE_HUE, { algae: 0.9 }, { algae: 0.85, host: 'yellow', all: 0.09 }],
    niche: coralNiche(0.35, 0.8, 0.4, 0.3, 0.3),
    share: 0.9,
    traits: coralTraits({ normalAlignment: 1.0, bleachResistance: 0.22 }),
  },
  {
    name: 'honeycomb',
    latin: 'Favia and Favites',
    guild: 'stony-coral',
    form: 'stars',
    sizeM: [0.2, 0.55],
    tallRatio: 0.62,
    lumps: 0.10,
    valley: { widthM: 0.0112, heightRatio: 0.42, septaPerCm: 13 },
    hues: [
      { algae: 0.95, fluo: 'green', glow: 0.8 },
      { algae: 0.85, host: 'yellow', all: 0.18 },
      { algae: 1.05, fluo: 'red', glow: 0.5 },
    ],
    niche: coralNiche(0.4, 0.9, 0.55, 0.35, 0.3),
    share: 1.0,
    traits: coralTraits({ bleachResistance: 0.25 }),
  },
  {
    name: 'brain',
    latin: 'Diploria and Platygyra',
    guild: 'stony-coral',
    form: 'brain',
    sizeM: [0.26, 0.9],
    tallRatio: 0.68,
    lumps: 0.07,
    valley: { widthM: 0.0098, heightRatio: 0.34, septaPerCm: 15 },
    hues: [
      { algae: 0.9, host: 'yellow', all: 0.11 },
      { algae: 0.85, fluo: 'green', glow: 0.9 },
      { algae: 1.0 },
    ],
    niche: coralNiche(0.45, 0.8, 0.5, 0.35, 0.2),
    share: 1.0,
    traits: coralTraits({ bleachResistance: 0.26 }),
  },
  {
    name: 'big-brain',
    latin: 'Colpophyllia and Symphyllia',
    guild: 'stony-coral',
    form: 'brain',
    sizeM: [0.24, 0.6],
    tallRatio: 0.6,
    lumps: 0.08,
    valley: { widthM: 0.021, heightRatio: 0.42, septaPerCm: 9 },
    hues: [
      { algae: 1.0, fluo: 'green', glow: 0.7 },
      { algae: 0.95, host: 'scarlet', all: 0.35, fluo: 'red', glow: 0.5 },
    ],
    niche: coralNiche(0.25, 0.8, 0.4, 0.3, 0.3),
    share: 0.6,
    traits: coralTraits({ bleachResistance: 0.24 }),
  },
  {
    name: 'leaf-plate',
    latin: 'Montipora and Echinopora',
    guild: 'stony-coral',
    form: 'plate',
    sizeM: [0.5, 1.5],
    tallRatio: 0.42,
    plateWaviness: 1.0,
    cup: { kind: 'pit', widthM: 0.0011, gapM: 0.0024 },
    hues: [
      { algae: 0.8, pale: 0.9 },
      { algae: 0.7, host: 'violet', all: 0.22, pale: 0.9 },
      { algae: 0.85, host: 'scarlet', all: 0.22, fluo: 'red', glow: 0.5, pale: 0.7 },
    ],
    niche: coralNiche(0.22, 0.7, 0.25, 0.25, 0.6),
    share: 1.1,
    traits: coralTraits({ flatGrowth: true, normalAlignment: 0.12, neighbourFootprintFactor: 0.36, bleachResistance: 0.15 }),
  },
  {
    name: 'deep-plate',
    latin: 'Agaricia and Leptoseris',
    guild: 'stony-coral',
    form: 'plate',
    sizeM: [0.35, 1.0],
    tallRatio: 0.22,
    plateWaviness: 0.3,
    cup: { kind: 'pit', widthM: 0.0024, gapM: 0.0040 },
    hues: [
      { algae: 1.05, pale: 0.7 },
      { algae: 0.95, fluo: 'orange', glow: 0.6, pale: 0.7 },
    ],
    niche: coralNiche(0.06, 0.9, 0.2, 0.3, 0.85, DEEP_CORAL_THERMAL),
    share: 1.3,
    traits: coralTraits({ flatGrowth: true, normalAlignment: 0.12, neighbourFootprintFactor: 0.36, bleachResistance: 0.28 }),
  },
  {
    name: 'pillar',
    latin: 'Dendrogyra',
    guild: 'stony-coral',
    form: 'pillar',
    sizeM: [0.6, 1.3],
    tallRatio: 1.7,
    cup: { kind: 'crown', widthM: 0.0034, gapM: 0.0042 },
    hues: [{ algae: 0.8, host: 'yellow', all: 0.07 }],
    niche: coralNiche(0.5, 0.4, 0.35, 0.2, 0.05),
    share: 0.15,
    traits: coralTraits({ bleachResistance: 0.18 }),
  },
  {
    name: 'mushroom',
    latin: 'Fungia',
    guild: 'stony-coral',
    form: 'disc',
    sizeM: [0.13, 0.22],
    tallRatio: 0.24,
    hues: [
      { algae: 0.8 },
      { algae: 0.6, host: 'rose', all: 0.35 },
      { algae: 0.85, fluo: 'green', glow: 0.9 },
    ],
    niche: coralNiche(0.3, 0.8, 0.2, 0.2, 0.05),
    share: 0.06,
    traits: coralTraits({ sandAffinity: 0.10, bleachResistance: 0.28 }),
  },
  {
    name: 'torch',
    latin: 'Euphyllia',
    guild: 'stony-coral',
    form: 'crowns',
    sizeM: [0.24, 0.5],
    tallRatio: 0.6,
    crownProfile: 'torch',
    cup: { kind: 'crown', widthM: 0.05, gapM: 0.042 },
    hues: [
      { algae: 0.75, fluo: 'green', glow: 1.0, pale: 0.9 },
      { algae: 0.85, fluo: 'cyan', glow: 0.8, pale: 0.8 },
    ],
    niche: coralNiche(0.2, 0.7, 0.25, 0.2, 0.35),
    share: 0.4,
    traits: coralTraits({ bleachResistance: 0.14 }),
  },
  {
    name: 'sun-cups',
    latin: 'Tubastraea',
    guild: 'stony-coral',
    form: 'crowns',
    sizeM: [0.1, 0.22],
    tallRatio: 0.6,
    crownProfile: 'sun',
    cup: { kind: 'crown', widthM: 0.018, gapM: 0.0125 },
    hues: [
      { algae: 0, host: 'orange', all: 1, pale: 0.3 },
      { algae: 0, host: 'yellow', all: 1.10, pale: 0.3 },
    ],
    niche: coralNiche(0.03, 1.0, 0.55, 0.35, 1.0, DEEP_CORAL_THERMAL),
    share: 0.8,
    traits: coralTraits({ normalAlignment: 1.0, symbiotic: false, bleachResistance: 1.0 }),
  },
];

export const CORALS: Readonly<Record<string, CoralRecord>> = Object.fromEntries(
  CORAL_RECORDS.map(coral => [coral.name, coral]),
);

const DIM_SPONGE_NICHE = softNiche(0.08, 1.3, 0.45, 0.35, 0.8);
const WARM_SPONGE_NICHE = softNiche(0.08, 1.3, 0.45, 0.35, 0.8, WARM_CORAL_THERMAL);
const SUN_WEED_NICHE = softNiche(0.6, 0.9, 0.5, 0.4, 0.2, COOL_HARDY_THERMAL);

// source: legacy reef-life/soft.ts and weed.ts 23 benthic soft coral, sponge, invertebrate and seaweed designs
export const BENTHIC_RECORDS: readonly BenthicRecord[] = [
  {
    name: 'sea-fan',
    latin: 'Gorgonia, nets',
    guild: 'soft-coral',
    sizeM: [0.45, 1.0],
    body: {
      kind: 'fan',
      pigment: plus(times(PIG.violet, 0.62), PIG.brownish, 0.5),
      pigmentAmount: 0.75,
      gapM: 0.0058,
      anastomose: true,
      polypColour: [0.3, 0.35, 1],
      thicknessScale: 1,
    },
    niche: softNiche(0.45, 0.8, 0.6, 0.25, 0.3, WARM_CORAL_THERMAL),
    share: 0.25,
    traits: benthicTraits({ footprintFactor: 0.2, neighbourFootprintFactor: 0.12, currentFacing: true, limpness: 0.16 }),
  },
  {
    name: 'red-fan',
    latin: 'Melithaea and Annella',
    guild: 'soft-coral',
    sizeM: [0.5, 1.6],
    body: {
      kind: 'fan',
      pigment: PIG.scarlet,
      pigmentAmount: 0.95,
      gapM: 0.011,
      anastomose: false,
      polypColour: [0.10, 0, 1],
      thicknessScale: 0.85,
    },
    niche: softNiche(0.05, 1.0, 0.55, 0.25, 1.0, DEEP_CORAL_THERMAL),
    share: 0.9,
    traits: benthicTraits({ footprintFactor: 0.2, neighbourFootprintFactor: 0.12, currentFacing: true, limpness: 0.16 }),
  },
  {
    name: 'sea-plume',
    latin: 'Antillogorgia, feathers',
    guild: 'soft-coral',
    sizeM: [0.5, 1.1],
    body: {
      kind: 'fan',
      pigment: PIG.brownish,
      pigmentAmount: 0.6,
      gapM: 0.016,
      anastomose: false,
      polypColour: [0.3, 0.5, 1],
      thicknessScale: 0.9,
    },
    niche: softNiche(0.3, 0.8, 0.45, 0.25, 0.2, WARM_CORAL_THERMAL),
    share: 0.22,
    traits: benthicTraits({ footprintFactor: 0.2, neighbourFootprintFactor: 0.12, currentFacing: true, limpness: 0.16 }),
  },
  {
    name: 'whips',
    latin: 'Ellisella, whips',
    guild: 'soft-coral',
    sizeM: [0.6, 1.5],
    body: { kind: 'whips' },
    niche: softNiche(0.04, 1.0, 0.4, 0.25, 0.9, DEEP_CORAL_THERMAL),
    share: 0.6,
    traits: benthicTraits({ footprintFactor: 0.2, neighbourFootprintFactor: 0.12, currentFacing: true, limpness: 0.3 }),
  },
  {
    name: 'leather',
    latin: 'Sarcophyton',
    guild: 'soft-coral',
    sizeM: [0.24, 0.6],
    body: { kind: 'leather' },
    niche: softNiche(0.4, 0.7, 0.4, 0.25, 0.2, WARM_CORAL_THERMAL),
    share: 0.4,
    traits: benthicTraits({ coverGroup: 'coral', limpness: 0.05, symbiotic: true, bleachResistance: 0.2 }),
  },
  {
    name: 'soft-tree',
    latin: 'Dendronephthya',
    guild: 'soft-coral',
    sizeM: [0.18, 0.5],
    body: { kind: 'soft-tree' },
    niche: softNiche(0.05, 1.1, 0.7, 0.25, 1.0, DEEP_CORAL_THERMAL),
    share: 0.9,
    traits: benthicTraits({ footprintFactor: 0.2, neighbourFootprintFactor: 0.12, limpness: 0.12 }),
  },
  {
    name: 'tube-sponge',
    latin: 'Aplysina',
    guild: 'sponge',
    sizeM: [0.3, 0.75],
    body: { kind: 'sponge', spongeForm: 'tubes', p1: PIG.yellow, p2: PIG.violet, amounts: [[1.0, 0], [0.1, 0.8], [0.7, 0.25]] },
    niche: WARM_SPONGE_NICHE,
    share: 0.7,
    traits: benthicTraits({ normalAlignment: 1.0 }),
  },
  {
    name: 'barrel-sponge',
    latin: 'Xestospongia',
    guild: 'sponge',
    sizeM: [0.5, 1.3],
    body: { kind: 'sponge', spongeForm: 'barrel', p1: PIG.scarlet, p2: PIG.brownish, amounts: [[0.35, 0.45], [0.45, 0.6]] },
    niche: softNiche(0.12, 0.8, 0.4, 0.3, 0.35, WARM_CORAL_THERMAL),
    share: 0.25,
    traits: benthicTraits({ normalAlignment: 1.0 }),
  },
  {
    name: 'rope-sponge',
    latin: 'Amphimedon',
    guild: 'sponge',
    sizeM: [0.3, 0.6],
    body: { kind: 'sponge', spongeForm: 'fingers', p1: PIG.scarlet, p2: PIG.violet, amounts: [[0.85, 0], [0.4, 0.5], [0.05, 0.9]] },
    niche: WARM_SPONGE_NICHE,
    share: 0.8,
    traits: benthicTraits({ normalAlignment: 1.0 }),
  },
  {
    name: 'crust-sponge',
    latin: 'Cliona and others',
    guild: 'sponge',
    sizeM: [0.14, 0.34],
    body: { kind: 'sponge', spongeForm: 'lump', p1: PIG.scarlet, p2: PIG.black, amounts: [[0.75, 0.05], [0.95, 0.15], [0.4, 0.05], [0.1, 0.35]] },
    niche: { ...DIM_SPONGE_NICHE, light: 0.05 },
    share: 1.3,
    traits: benthicTraits({ normalAlignment: 1.0 }),
  },
  {
    name: 'anemone',
    latin: 'Heteractis',
    guild: 'invert',
    sizeM: [0.24, 0.5],
    body: { kind: 'anemone' },
    niche: softNiche(0.4, 0.7, 0.4, 0.25, 0.2, COOL_HARDY_THERMAL),
    share: 0.05,
    traits: benthicTraits({ limpness: 0.5, symbiotic: true, bleachResistance: 0.35 }),
  },
  {
    name: 'giant-clam',
    latin: 'Tridacna',
    guild: 'invert',
    sizeM: [0.22, 0.7],
    body: { kind: 'giant-clam' },
    niche: softNiche(0.65, 0.4, 0.4, 0.25, 0.05, WARM_CORAL_THERMAL, true),
    share: 0.03,
    traits: benthicTraits({ normalAlignment: 1.0, symbiotic: true, bleachResistance: 0.30 }),
  },
  {
    name: 'urchin',
    latin: 'Diadema and Echinometra',
    guild: 'invert',
    sizeM: [0.16, 0.36],
    body: { kind: 'urchin' },
    niche: softNiche(0.6, 1.0, 0.5, 0.4, 0.2, COOL_HARDY_THERMAL),
    share: 0.08,
    traits: benthicTraits({ normalAlignment: 1.0 }),
  },
  {
    name: 'starfish',
    latin: 'Linckia, Fromia, Protoreaster',
    guild: 'invert',
    sizeM: [0.10, 0.26],
    body: { kind: 'starfish' },
    niche: softNiche(0.4, 1.2, 0.3, 0.4, 0.3, COOL_HARDY_THERMAL),
    share: 0.012,
    traits: benthicTraits({ sandAffinity: 0.05 }),
  },
  {
    name: 'feather-star',
    latin: 'Comatulida',
    guild: 'invert',
    sizeM: [0.2, 0.36],
    body: { kind: 'feather-star' },
    niche: softNiche(0.12, 1.2, 0.65, 0.25, 0.6, DEEP_CORAL_THERMAL),
    share: 0.45,
    traits: benthicTraits({ normalAlignment: 1.0, limpness: 0.4 }),
  },
  {
    name: 'sea-cucumber',
    latin: 'Holothuria',
    guild: 'invert',
    sizeM: [0.2, 0.4],
    body: { kind: 'sea-cucumber' },
    niche: softNiche(0.4, 1.0, 0.15, 0.2, 0, COOL_HARDY_THERMAL),
    share: 0.015,
    traits: benthicTraits({ normalAlignment: 1.0, sandAffinity: 0.10 }),
  },
  {
    name: 'fan-worms',
    latin: 'Sabellastarte and Spirobranchus',
    guild: 'invert',
    sizeM: [0.08, 0.16],
    body: { kind: 'fan-worms' },
    niche: softNiche(0.4, 1.2, 0.4, 0.3, 0.5, COOL_HARDY_THERMAL),
    share: 0.10,
    traits: benthicTraits({ limpness: 0.2 }),
  },
  {
    name: 'snails',
    latin: 'Trochus, Turbo and others',
    guild: 'invert',
    sizeM: [0.05, 0.10],
    body: { kind: 'snails' },
    niche: softNiche(0.6, 1.0, 0.5, 0.4, 0.2, COOL_HARDY_THERMAL),
    share: 0.02,
    traits: benthicTraits(),
  },
  {
    name: 'halimeda',
    latin: 'Halimeda, chains of discs',
    guild: 'weed',
    sizeM: [0.10, 0.2],
    body: { kind: 'halimeda' },
    niche: { ...SUN_WEED_NICHE, light: 0.35, thermalWindowC: WARM_CORAL_THERMAL, requiresCalcite: true },
    share: 0.22,
    traits: benthicTraits({ coverGroup: 'weed', sandAffinity: 0.12, limpness: 0.1 }),
  },
  {
    name: 'sargassum',
    latin: 'Sargassum',
    guild: 'weed',
    sizeM: [0.22, 0.6],
    body: { kind: 'bushy-weed', pigment: times(PIG.brown, 0.8), amount: 0.8, bladeLengthM: 0.032, bladeWidthM: 0.0042, ruffle: 0.25, thin: 0.35, forks: 3, hasFloats: true },
    niche: { ...SUN_WEED_NICHE, light: 0.9, lightSpreadLn: 0.4, flow: 0.6 },
    share: 0.4,
    traits: benthicTraits({ coverGroup: 'weed', limpness: 0.45 }),
  },
  {
    name: 'red-weed',
    latin: 'Plocamium, Asparagopsis and others',
    guild: 'weed',
    sizeM: [0.10, 0.22],
    body: { kind: 'bushy-weed', pigment: PIG.red, amount: 0.6, bladeLengthM: 0.022, bladeWidthM: 0.0014, ruffle: 0, thin: 0.35, forks: 3, hasFloats: false },
    niche: softNiche(0.18, 1.0, 0.45, 0.3, 0.5, COOL_HARDY_THERMAL),
    share: 0.4,
    traits: benthicTraits({ coverGroup: 'weed', limpness: 0.45 }),
  },
  {
    name: 'sea-lettuce',
    latin: 'Ulva',
    guild: 'weed',
    sizeM: [0.10, 0.24],
    body: { kind: 'bushy-weed', pigment: PIG.green, amount: 0.42, bladeLengthM: 0.075, bladeWidthM: 0.026, ruffle: 0.5, thin: 0.5, forks: 0, hasFloats: false },
    niche: { ...SUN_WEED_NICHE, light: 0.95, lightSpreadLn: 0.3 },
    share: 0.12,
    traits: benthicTraits({ coverGroup: 'weed', limpness: 0.45 }),
  },
  {
    name: 'dictyota',
    latin: 'Dictyota and Lobophora',
    guild: 'weed',
    sizeM: [0.08, 0.16],
    body: { kind: 'bushy-weed', pigment: times(PIG.brown, 0.6), amount: 0.75, bladeLengthM: 0.030, bladeWidthM: 0.0062, ruffle: 0.28, thin: 0.4, forks: 1, hasFloats: false },
    niche: SUN_WEED_NICHE,
    share: 0.5,
    traits: benthicTraits({ coverGroup: 'weed', limpness: 0.45 }),
  },
];

export const BENTHICS: Readonly<Record<string, BenthicRecord>> = Object.fromEntries(
  BENTHIC_RECORDS.map(item => [item.name, item]),
);

export const BASE_ORGANISMS: readonly ReefOrganismRecord[] = [...CORAL_RECORDS, ...BENTHIC_RECORDS];

// source: Hurd & Pilditch 2011 kelp blade waves; src/makers/life/biospheres/bases/sea.ts giant kelp range
export const KELP_RECORD: KelpRecord = {
  name: 'giant-kelp',
  latin: 'Macrocystis',
  depthRangeM: [2, 35],
  thermalWindowC: [-1, 5, 19, 24],
  stipeCountRange: [5, 14],
  spacingM: 2.7,
  limpness: 0.85,
};

// source: Infantes et al. 2012 seagrass shoot density ~600/m^2
export const SEAGRASS_RECORD: SeagrassRecord = {
  name: 'seagrass',
  latin: 'Thalassia and Posidonia',
  depthRangeM: [0.6, 18],
  thermalWindowC: [4, 12, 30, 36],
  shootsPerM2: 600,
  bladeHeightM: 0.42,
  tuftSpacingM: 0.17,
  limpness: 0.55,
};

// source: Gaill et al. 1997 tube worm growth; legacy reef-life/deep.ts vent community
export const VENT_RECORD: VentCommunityRecord = {
  name: 'hydrothermal-vent',
  minDepthM: 15,
  minVentStrength: 0.05,
  chimneyHeightRangeM: [1.6, 5.2],
  tubeWormHeightRangeM: [0.45, 1.4],
  smokePlumeHeightM: 4.5,
};

// source: Haddock & Case 1999 bioluminescent drifter peaks 440-506 nm; legacy reef-life/deep.ts
export const DRIFTER_RECORDS: readonly DrifterRecord[] = [
  { name: 'jelly', latin: 'Pelagia and Atolla', minDepthM: 4, sizeM: 0.35, glowPeakNm: 470, glowPowerW: 0.0022 },
  { name: 'comb', latin: 'Ctenophora', minDepthM: 10, sizeM: 0.36, glowPeakNm: 470, glowPowerW: 0.0045 },
  { name: 'chain', latin: 'Siphonophorae', minDepthM: 25, sizeM: 0.80, glowPeakNm: 506, glowPowerW: 0.0060 },
  { name: 'spark', latin: 'Dinoflagellata and radiolaria', minDepthM: 0.5, sizeM: 0.003, glowPeakNm: 470, glowPowerW: 0.00018 },
];

export interface ImaginedSeaContext {
  readonly imaginedLife: boolean;
  readonly starWarmthK: Kelvin;
  readonly bestWaterNm?: number;
  readonly gravityMS2: MetresPerSecond2;
  readonly seed: number;
  readonly meanSeaC?: number;
}

const EARTH_GRAVITY_MS2: MetresPerSecond2 = 9.81;

// source: legacy reef-life/other.ts (INVENTED, off by default unless imaginedLife is true)
export function imaginedReefKinds(context: ImaginedSeaContext, count = 6): readonly CoralRecord[] {
  if (!context.imaginedLife || count <= 0) return [];
  const rng = new Rand(childOf(context.seed, 'community', 169));
  const pigment = harvestPigment(context.starWarmthK, context.bestWaterNm ?? 480);
  const gravityScale = (Math.max(0.2, context.gravityMS2) / EARTH_GRAVITY_MS2) ** -0.5;
  const baseTempC = context.meanSeaC ?? 24;
  const thermalWindowC: readonly [number, number, number, number] = [
    baseTempC - 14,
    baseTempC - 6,
    baseTempC + 6,
    baseTempC + 14,
  ];
  const out: CoralRecord[] = [];
  for (let i = 0; i < count; i++) {
    const base = CORAL_RECORDS[Math.floor(rng.u() * CORAL_RECORDS.length)]!;
    const vary = (): number => Math.min(1.85, Math.max(0.55, Math.exp(0.32 * rng.n())));
    const glowKey: FluoKey = rng.u() < 0.4 ? 'orange' : rng.u() < 0.65 ? 'cyan' : 'none';
    out.push({
      ...base,
      name: `imagined-${context.seed >>> 0}-${i}-${base.name}`,
      baseDesignId: base.name,
      imagined: true,
      latin: '',
      tallRatio: base.tallRatio * gravityScale * vary(),
      ...base.forkDeg !== undefined && { forkDeg: Math.min(80, base.forkDeg * vary()) },
      ...base.gapM !== undefined && { gapM: base.gapM * vary() },
      ...base.upPull !== undefined && { upPull: base.upPull * vary() },
      ...base.wander !== undefined && { wander: base.wander * 1.6 },
      niche: {
        ...base.niche,
        thermalWindowC,
        requiresCalcite: false,
      },
      hues: [{
        algae: 0.10,
        customHostPigment: pigment,
        all: 0.7 + 0.4 * rng.u(),
        pale: 0.7,
        fluo: glowKey,
        glow: glowKey === 'none' ? 0 : 1,
      }],
    });
  }
  return out;
}

export function organismCatalog(context?: ImaginedSeaContext): readonly ReefOrganismRecord[] {
  if (!context?.imaginedLife) return BASE_ORGANISMS;
  return [...BASE_ORGANISMS, ...imaginedReefKinds(context)];
}
