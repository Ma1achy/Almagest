import { broken } from '../../core/result';
import { draw } from '../../core/chain';
import humanRaw from '../made/old/settlements/records.json';
import otherRaw from '../alien/old/other-peoples/records.json';
import archRaw from '../made/old/architecture/architecture/records.json';
import { kelvinToCelsius, type Kelvin, type Metres, type Ratio } from './units';

export type CraftKey =
  | 'earth'
  | 'wood'
  | 'stone'
  | 'brick'
  | 'lime'
  | 'glass'
  | 'iron'
  | 'concrete'
  | 'steel'
  | 'beyond';

export const CRAFT_KEYS: readonly CraftKey[] = [
  'earth',
  'wood',
  'stone',
  'brick',
  'lime',
  'glass',
  'iron',
  'concrete',
  'steel',
  'beyond',
];

export type MoverKey =
  | 'foot'
  | 'pack'
  | 'cart'
  | 'barge'
  | 'train'
  | 'tram'
  | 'car'
  | 'lorry'
  | 'boat'
  | 'sail'
  | 'ship'
  | 'wing'
  | 'swim'
  | 'rocket';

export interface MoverSpec {
  readonly key: MoverKey;
  readonly gradePreferred: Ratio;
  readonly gradeMax: Ratio;
  readonly minTurnRadiusM: Metres;
  readonly widthM: Metres;
  readonly speedMs: number;
  readonly costPerTonneKm: number;
  readonly medium: 'land' | 'water' | 'air' | 'space';
}

// source: src/makers/made/old/settlements/people.ts MOVERS, extended with orbital launch rocket.
export const MOVER_SPECS: Readonly<Record<MoverKey, MoverSpec>> = {
  foot: { key: 'foot', gradePreferred: 0.12, gradeMax: 0.6, minTurnRadiusM: 0.5, widthM: 0.9, speedMs: 1.4, costPerTonneKm: 1.0, medium: 'land' },
  pack: { key: 'pack', gradePreferred: 0.12, gradeMax: 0.35, minTurnRadiusM: 2, widthM: 1.6, speedMs: 1.2, costPerTonneKm: 0.55, medium: 'land' },
  cart: { key: 'cart', gradePreferred: 0.05, gradeMax: 0.14, minTurnRadiusM: 6, widthM: 3.2, speedMs: 1.0, costPerTonneKm: 0.2, medium: 'land' },
  barge: { key: 'barge', gradePreferred: 0, gradeMax: 0, minTurnRadiusM: 45, widthM: 12, speedMs: 0.9, costPerTonneKm: 0.012, medium: 'water' },
  train: { key: 'train', gradePreferred: 0.01, gradeMax: 0.025, minTurnRadiusM: 400, widthM: 9, speedMs: 18, costPerTonneKm: 0.01, medium: 'land' },
  tram: { key: 'tram', gradePreferred: 0.04, gradeMax: 0.09, minTurnRadiusM: 20, widthM: 6, speedMs: 7, costPerTonneKm: 0.05, medium: 'land' },
  car: { key: 'car', gradePreferred: 0.06, gradeMax: 0.17, minTurnRadiusM: 25, widthM: 6.5, speedMs: 14, costPerTonneKm: 0.06, medium: 'land' },
  lorry: { key: 'lorry', gradePreferred: 0.04, gradeMax: 0.1, minTurnRadiusM: 90, widthM: 7.3, speedMs: 20, costPerTonneKm: 0.03, medium: 'land' },
  boat: { key: 'boat', gradePreferred: 0, gradeMax: 0, minTurnRadiusM: 6, widthM: 3, speedMs: 1.5, costPerTonneKm: 0.05, medium: 'water' },
  sail: { key: 'sail', gradePreferred: 0, gradeMax: 0, minTurnRadiusM: 60, widthM: 60, speedMs: 2.5, costPerTonneKm: 0.006, medium: 'water' },
  ship: { key: 'ship', gradePreferred: 0, gradeMax: 0, minTurnRadiusM: 900, widthM: 220, speedMs: 8, costPerTonneKm: 0.0008, medium: 'water' },
  wing: { key: 'wing', gradePreferred: 9, gradeMax: 9, minTurnRadiusM: 3, widthM: 0, speedMs: 9, costPerTonneKm: 1.4, medium: 'air' },
  swim: { key: 'swim', gradePreferred: 0, gradeMax: 0, minTurnRadiusM: 1, widthM: 0, speedMs: 1.2, costPerTonneKm: 0.6, medium: 'water' },
  rocket: { key: 'rocket', gradePreferred: 9, gradeMax: 9, minTurnRadiusM: 500, widthM: 40, speedMs: 7800, costPerTonneKm: 0.25, medium: 'space' },
};

export interface PeopleHabitsRecord {
  readonly green: Ratio;
  readonly closed: Ratio;
  readonly yard: Ratio;
  readonly straight: Ratio;
  readonly hedge: Ratio;
  readonly curl: Ratio;
  readonly avenue: Ratio;
  readonly open: Ratio;
}

export interface PeopleBaseRecord {
  readonly version: number;
  readonly id: string;
  readonly family: 'human' | 'other';
  readonly baseSummary: string;
  readonly seed: number;
  readonly body: {
    readonly heightM: number;
    readonly massKg: number;
    readonly doorWidthM: number;
    readonly doorHeightM: number;
    readonly reachM: number;
    readonly stepRiseM: number;
    readonly limbs: number;
    readonly symmetry: 'two' | 'radial' | 'none';
    readonly minRoomM2: number;
  };
  readonly senses: {
    readonly sight: Ratio;
    readonly smell: Ratio;
    readonly sound: Ratio;
    readonly touch: Ratio;
    readonly bandNm: readonly [number, number];
  };
  readonly environment: {
    readonly tempRangeC: readonly [number, number];
    readonly medium: 'air' | 'water';
    readonly solvent: string;
    readonly ploughMaxSlope: Ratio;
  };
  readonly demography: {
    readonly densePerKm2: number;
    readonly annualGrowthRate: number;
    readonly householdSize: number;
    readonly urbanShare: Ratio;
    readonly rankExponent: number;
    readonly generationYears: number;
  };
  readonly food: {
    readonly grain: Ratio;
    readonly paddy: Ratio;
    readonly herd: Ratio;
    readonly garden: Ratio;
    readonly orchard: Ratio;
    readonly fish: Ratio;
    readonly brought: Ratio;
    readonly landPerHeadHa: number;
    readonly irrigationShare: Ratio;
  };
  readonly craft: Readonly<Record<CraftKey, number>>;
  readonly movers: readonly MoverKey[];
  readonly maxPieceTonnes: number;
  readonly powerPerHeadW: number;
  readonly usesLifts: boolean;
  readonly society: {
    readonly enclosed: Ratio;
    readonly splitInheritance: Ratio;
    readonly planningOrder: Ratio;
    readonly wealthInequality: Ratio;
    readonly warRisk: Ratio;
  };
  readonly sacred: {
    readonly workShare: Ratio;
    readonly highGround: Ratio;
    readonly waterAffinity: Ratio;
    readonly facingDeg: number | null;
    readonly deadPlacement: 'beside' | 'apart' | 'none';
  };
  readonly habits: PeopleHabitsRecord;
  readonly causesNeeded: {
    readonly minTempK: Kelvin;
    readonly maxTempK: Kelvin;
    readonly medium: 'air' | 'water';
    readonly minWaterShare: Ratio;
  };
}

export interface ArchitectureWaySummary {
  readonly id: string;
  readonly title: string;
  readonly clime: string;
  readonly years: readonly [number, number];
  readonly craft: number;
  readonly planKind: string;
  readonly roofForm: string;
  readonly wallName: string;
  readonly storeyRange: readonly [number, number];
  readonly storeyHeightM: Metres;
  readonly partyWall: boolean;
}

interface RawPeopleJson {
  v: number;
  id: string;
  base: string;
  seed: number;
  body: { height: number; mass: number; door: readonly number[]; reach: number; step: number; limbs: number; plan: 'two' | 'radial' | 'none'; room: number };
  senses: { sight: number; smell: number; sound: number; touch: number; band: readonly number[] };
  stands: { T: readonly number[]; medium: 'air' | 'water'; solvent: string; plough: number };
  time: { now: number; came: number; age: number; here: boolean };
  number: { dense: number; grow: number; house: number; town: number; rank: number };
  food: { grain: number; paddy: number; herd: number; garden: number; orchard: number; fish: number; brought: number; land: number; water: number };
  craft: Record<CraftKey, number>;
  carry: MoverKey[];
  piece: number;
  power: number;
  lift: boolean;
  share: { enclosed: number; split: number; order: number; rich: number; war: number };
  sacred: { much: number; high: number; water: number; face: number | null; dead: 'beside' | 'apart' | 'none' };
  habits?: Partial<PeopleHabitsRecord>;
}

interface RawArchJson {
  id: string;
  title?: string;
  clime?: string;
  years?: readonly number[];
  craft?: number;
  plan?: { kind?: string; storeys?: readonly number[]; high?: number; party?: boolean };
  wall?: { name?: string };
  roof?: { form?: string };
}

function pair(two: readonly number[]): [number, number] {
  const [a, b] = two;
  return a !== undefined && b !== undefined && two.length === 2 ? [a, b] : broken(`a range has two ends, not ${two.length}`);
}

function normalizeBaseRecord(raw: RawPeopleJson, family: 'human' | 'other'): PeopleBaseRecord {
  const habits: PeopleHabitsRecord = {
    green: raw.habits?.green ?? draw(raw.seed, 'people.habit', 1),
    closed: raw.habits?.closed ?? draw(raw.seed, 'people.habit', 2),
    yard: raw.habits?.yard ?? draw(raw.seed, 'people.habit', 3),
    straight: raw.habits?.straight ?? draw(raw.seed, 'people.habit', 4),
    hedge: raw.habits?.hedge ?? draw(raw.seed, 'people.habit', 5),
    curl: raw.habits?.curl ?? draw(raw.seed, 'people.habit', 6),
    avenue: raw.habits?.avenue ?? draw(raw.seed, 'people.habit', 7),
    open: raw.habits?.open ?? draw(raw.seed, 'people.habit', 8),
  };
  return {
    version: raw.v,
    id: raw.id,
    family,
    baseSummary: raw.base,
    seed: raw.seed,
    body: {
      heightM: raw.body.height,
      massKg: raw.body.mass,
      doorWidthM: pair(raw.body.door)[0],
      doorHeightM: pair(raw.body.door)[1],
      reachM: raw.body.reach,
      stepRiseM: raw.body.step,
      limbs: raw.body.limbs,
      symmetry: raw.body.plan,
      minRoomM2: raw.body.room,
    },
    senses: {
      sight: raw.senses.sight,
      smell: raw.senses.smell,
      sound: raw.senses.sound,
      touch: raw.senses.touch,
      bandNm: pair(raw.senses.band),
    },
    environment: {
      tempRangeC: pair(raw.stands.T),
      medium: raw.stands.medium,
      solvent: raw.stands.solvent,
      ploughMaxSlope: raw.stands.plough,
    },
    demography: {
      densePerKm2: raw.number.dense,
      annualGrowthRate: raw.number.grow,
      householdSize: raw.number.house,
      urbanShare: raw.number.town,
      rankExponent: raw.number.rank,
      generationYears: raw.time.age,
    },
    food: {
      grain: raw.food.grain,
      paddy: raw.food.paddy,
      herd: raw.food.herd,
      garden: raw.food.garden,
      orchard: raw.food.orchard,
      fish: raw.food.fish,
      brought: raw.food.brought,
      landPerHeadHa: raw.food.land,
      irrigationShare: raw.food.water,
    },
    craft: { ...raw.craft },
    movers: [...raw.carry],
    maxPieceTonnes: raw.piece,
    powerPerHeadW: raw.power,
    usesLifts: raw.lift,
    society: {
      enclosed: raw.share.enclosed,
      splitInheritance: raw.share.split,
      planningOrder: raw.share.order,
      wealthInequality: raw.share.rich,
      warRisk: raw.share.war,
    },
    sacred: {
      workShare: raw.sacred.much,
      highGround: raw.sacred.high,
      waterAffinity: raw.sacred.water,
      facingDeg: raw.sacred.face,
      deadPlacement: raw.sacred.dead,
    },
    habits,
    causesNeeded: {
      minTempK: pair(raw.stands.T)[0] + 273.15,
      maxTempK: pair(raw.stands.T)[1] + 273.15,
      medium: raw.stands.medium,
      minWaterShare: raw.stands.medium === 'water' ? 0.5 : 0.05,
    },
  };
}

const HUMAN_BASES: readonly PeopleBaseRecord[] = Object.values(humanRaw as Record<string, RawPeopleJson>)
  .sort((a, b) => a.id < b.id ? -1 : 1)
  .map(entry => normalizeBaseRecord(entry, 'human'));

const OTHER_BASES: readonly PeopleBaseRecord[] = Object.values(otherRaw as Record<string, RawPeopleJson>)
  .sort((a, b) => a.id < b.id ? -1 : 1)
  .map(entry => normalizeBaseRecord(entry, 'other'));

export const ALL_PEOPLE_BASES: readonly PeopleBaseRecord[] = [...HUMAN_BASES, ...OTHER_BASES];

export const ARCHITECTURE_WAYS: readonly ArchitectureWaySummary[] = Object.values(archRaw as Record<string, RawArchJson>)
  .filter(entry => typeof entry.id === 'string')
  .sort((a, b) => a.id < b.id ? -1 : 1)
  .map(entry => ({
    id: entry.id,
    title: entry.title ?? entry.id,
    clime: entry.clime ?? 'shire',
    years: pair(entry.years ?? [1500, 1900]),
    craft: entry.craft ?? 0.5,
    planKind: entry.plan?.kind ?? 'house',
    roofForm: entry.roof?.form ?? 'gable',
    wallName: entry.wall?.name ?? 'rubble',
    storeyRange: pair(entry.plan?.storeys ?? [1, 2]),
    storeyHeightM: entry.plan?.high ?? 2.7,
    partyWall: entry.plan?.party ?? false,
  }));

export function getPeopleBases(includeOtherSocieties: boolean): readonly PeopleBaseRecord[] {
  return includeOtherSocieties ? ALL_PEOPLE_BASES : HUMAN_BASES;
}

export function validatePeopleRecord(record: PeopleBaseRecord): string[] {
  const errors: string[] = [];
  const checkRange = (label: string, value: number, low: number, high: number) => {
    if (!(value >= low && value <= high)) errors.push(`${label}=${value} outside ${low}..${high}`);
  };
  const foodSum =
    record.food.grain +
    record.food.paddy +
    record.food.herd +
    record.food.garden +
    record.food.orchard +
    record.food.fish +
    record.food.brought;
  checkRange('foodSum', foodSum, 0.99, 1.01);
  const senseSum = record.senses.sight + record.senses.smell + record.senses.sound + record.senses.touch;
  checkRange('senseSum', senseSum, 0.99, 1.01);
  checkRange('body.heightM', record.body.heightM, 0.01, 60);
  checkRange('demography.urbanShare', record.demography.urbanShare, 0, 1);
  checkRange('demography.rankExponent', record.demography.rankExponent, 0.4, 2.5);
  for (const key of CRAFT_KEYS) checkRange(`craft.${key}`, record.craft[key], 0, 5);
  if (record.craft.steel > record.craft.iron + 0.3) errors.push('steel requires iron');
  if (record.craft.concrete > 0.5 && record.craft.lime < 0.3) errors.push('concrete requires lime');
  if (record.usesLifts && record.craft.steel < 0.2) errors.push('lifts require steel');
  if (record.movers.includes('train') && record.craft.iron < 0.4) errors.push('trains require iron');
  if (record.food.brought > 0.3 && !record.movers.some(mover => MOVER_SPECS[mover].costPerTonneKm < 0.02)) {
    errors.push('imported food requires cheap bulk transport');
  }
  return errors;
}

export function selectArchitectureWay(
  craftLevel: number,
  temperatureK: Kelvin,
  rainMYr: number,
  isCoastal: boolean,
  seed: number,
): ArchitectureWaySummary {
  const tempC = kelvinToCelsius(temperatureK);
  const targetClime =
    tempC < 2
      ? 'arctic'
      : tempC < 9
        ? 'taiga'
        : rainMYr < 0.35
          ? 'desert'
          : rainMYr < 0.65 && tempC > 18
            ? 'dryhills'
            : rainMYr > 1.8 && tempC > 20
              ? 'monsoon'
              : tempC > 23
                ? 'tropic'
                : isCoastal
                  ? 'coast'
                  : 'shire';

  let best = ARCHITECTURE_WAYS[0]!;
  let bestScore = -Infinity;
  for (let i = 0; i < ARCHITECTURE_WAYS.length; i++) {
    const way = ARCHITECTURE_WAYS[i]!;
    const climeBonus = way.clime === targetClime ? 1.0 : 0.2;
    const craftDiff = Math.abs(way.craft - craftLevel);
    const score = climeBonus - 1.4 * craftDiff + 0.15 * draw(seed, 'arch.way.pick', i);
    if (score > bestScore) {
      bestScore = score;
      best = way;
    }
  }
  return best;
}
