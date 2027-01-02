import { type Figured } from '../../../land/planet-sites/land/ground/datum-radius';
import type { ToolUseOrigin } from '../../../life/biospheres/gives';
import { childOf, draw } from '../../../../core/random/chain';
import { carriedBy } from '../../../../universe/common';
import { LEAF_OXYGEN, PEOPLE_AGE_GYR } from '../../../../universe/systems/air/oxygen';
import { developmentOf, fallOf, USUAL_DANGERS, type DevelopmentOptions, type DevelopmentPlan, type DevelopmentState, type DevelopmentStepId, type Fall, type WorldGives } from '../development';
import { selectPeopleVariant } from './choose';
import type { ColonyPassage } from './colony';
import type {
  CraftKey,
  MoverKey,
  PeopleBaseRecord,
} from '../records';
import {
  clampUnit,
  momentAtElapsedYears,
  squareMetresToHectares,
  type Hectares,
  type Kelvin,
  type Metres,
  type Moment,
  type PopulationCount,
  type Ratio,
  type Watts,
  type Years,
} from '../units';

export interface WorldCauses {
  readonly universeSeed: number;
  readonly bodyAddress: string;
  readonly worldSeed: number;
  readonly radiusM: Metres;
  readonly land?: Figured['land'];
  readonly gravityMs2: number;
  readonly temperatureK: Kelvin;
  readonly foundingTemperatureK?: Kelvin;
  readonly pressurePa: number;
  readonly waterShare: Ratio;
  readonly rainMYr: number;
  readonly oxygenFraction: Ratio;
  readonly starLuminosityW: Watts;
  readonly orbitRadiusM: Metres;
  readonly systemAgeGyr: number;
  readonly oreRichness: Ratio;
  readonly woodShare: Ratio;
  readonly arableShare: Ratio;
  readonly gives?: WorldGives;
}

export interface PeoplePresenceConfig {
  readonly peoplesRarity: Ratio;
  readonly includeOtherSocieties?: boolean;
  readonly referenceOriginMoment?: Moment;
}

export interface PeopleWorldOverrides {
  readonly forcePresent?: boolean;
  readonly originMoment?: Moment;
  readonly origin?: WorldPeopleRecord['origin'];
  readonly rarityOverride?: Ratio;
  readonly populationScale?: number;
  readonly peopleSeed?: number;
  readonly baseRecord?: PeopleBaseRecord;
  readonly development?: DevelopmentOptions;
  readonly passage?: ColonyPassage;
}

export type MilestoneId =
  | 'origin'
  | 'farming'
  | 'bronze-iron'
  | 'masonry-cities'
  | 'navigation'
  | 'steam-industry'
  | 'electricity-radio'
  | 'orbital-flight'
  | 'interplanetary'
  | 'stellar-gathering';

export interface CivilisationMilestone {
  readonly id: MilestoneId;
  readonly elapsedYears: Years;
  readonly reachedMoment: Moment;
  readonly cause: string;
}

export type HistoryShockKind = 'plague' | 'famine' | 'war-decline' | 'recovery';

export interface HistoryShock {
  readonly kind: HistoryShockKind;
  readonly startYears: Years;
  readonly durationYears: Years;
  readonly severity: Ratio;
  readonly startMoment: Moment;
  readonly cause: string;
}

export interface WorldPeopleRecord {
  readonly causes: WorldCauses;
  readonly bodyAddress: string;
  readonly worldSeed: number;
  readonly peopleSeed: number;
  readonly origin: 'native' | 'arrived';
  readonly originReason: string;
  readonly lineage?: ToolUseOrigin;
  readonly originMoment: Moment;
  readonly plan: DevelopmentPlan;
  readonly fall: Fall;
  readonly baseRecord: PeopleBaseRecord;
  readonly parentBases: readonly [string, string];
  readonly blendWeight: Ratio;
  readonly milestones: readonly CivilisationMilestone[];
  readonly shocks: readonly HistoryShock[];
  readonly totalLandHa: Hectares;
  readonly arableLandHa: Hectares;
  readonly passage?: ColonyPassage;
}

export interface CivilisationSnapshot {
  readonly bodyAddress: string;
  readonly peopleSeed: number;
  readonly moment: Moment;
  readonly elapsedYears: Years;
  readonly origin: 'native' | 'arrived';
  readonly alive: boolean;
  readonly stage: MilestoneId | 'pre-origin' | 'ruins';
  readonly populationCount: PopulationCount;
  readonly foodCapacityHeads: PopulationCount;
  readonly localFoodShare: Ratio;
  readonly importedFoodShare: Ratio;
  readonly landPerHeadHa: Hectares;
  readonly urbanShare: Ratio;
  readonly rankExponent: number;
  readonly craft: Readonly<Record<CraftKey, number>>;
  readonly movers: readonly MoverKey[];
  readonly powerPerHeadW: Watts;
  readonly totalPowerW: Watts;
  readonly kardashev: number;
  readonly development: DevelopmentState;
  readonly reachedMilestones: readonly CivilisationMilestone[];
  readonly activeShocks: readonly HistoryShock[];
  readonly reasons: readonly string[];
}

export function settledWarmthFits(temperatureK: Kelvin): boolean {
  return temperatureK >= 255 && temperatureK <= 325;
}

export function settledAirFits(pressurePa: number): boolean {
  return pressurePa >= 1.5e4 && pressurePa <= 6e5;
}

// source: isWorldHabitableForPeople asks the same air and age of a world whose own people rose there; neither needs its ground or its life to be read, and both hold at every earlier date
export const mayRaisePeople = ({ air, ageGyr }: { readonly air: number; readonly ageGyr: number | null }) =>
  settledAirFits(air) && (ageGyr === null || ageGyr >= PEOPLE_AGE_GYR);

const fitsOthers = (temperatureK: Kelvin, radiusM: number, gravityMs2: number) =>
  temperatureK >= 180 && temperatureK <= 540 && radiusM >= 4e5 && gravityMs2 >= 0.5 && gravityMs2 <= 25;

export const maySettle = ({ air, warmth, radius }: { readonly air: number; readonly warmth: Kelvin; readonly radius: number }, gravityMs2: number, includeOtherSocieties: boolean) =>
  settledAirFits(air) && settledWarmthFits(warmth) || includeOtherSocieties && fitsOthers(warmth, radius, gravityMs2);

export function isWorldHabitableForPeople(causes: WorldCauses, includeOtherSocieties: boolean): { readonly fit: boolean; readonly origin: 'native' | 'arrived'; readonly reason: string } {
  const temperate = settledWarmthFits(causes.foundingTemperatureK ?? causes.temperatureK) && settledAirFits(causes.pressurePa);
  const nativeEligible =
    temperate &&
    causes.waterShare >= 0.08 &&
    causes.waterShare <= 0.96 &&
    causes.oxygenFraction >= LEAF_OXYGEN &&
    causes.systemAgeGyr >= PEOPLE_AGE_GYR;
  if (nativeEligible) {
    return { fit: true, origin: 'native', reason: 'temperate air, liquid water, sufficient oxygen and biological age' };
  }
  const arrivedEligible =
    causes.radiusM >= 4e5 &&
    causes.gravityMs2 >= 0.5 &&
    causes.gravityMs2 <= 25 &&
    (temperate || (includeOtherSocieties && causes.temperatureK >= 180 && causes.temperatureK <= 540));
  if (arrivedEligible && causes.systemAgeGyr >= PEOPLE_AGE_GYR * 0.5) {
    return { fit: true, origin: 'arrived', reason: 'world lacks native biosphere conditions; settled by arrival' };
  }
  return { fit: false, origin: 'native', reason: 'outside survivable temperature, pressure, or age bounds' };
}

// source: OURS, those who came crossed between stars, so they know all that needs
const ARRIVED_WITH: ReadonlySet<DevelopmentStepId> = new Set(['metal', 'electric', 'atom', 'orbit', 'system']);

function buildMilestones(originMoment: Moment, origin: 'native' | 'arrived', plan: DevelopmentPlan): readonly CivilisationMilestone[] {
  const of = (id: MilestoneId, step: DevelopmentStepId) => [id, plan.steps[step].firstReachedYears, plan.steps[step].reason] as const;
  const found: readonly (readonly [MilestoneId, Years | null, string])[] = [
    ['origin', 0, origin === 'arrived' ? 'they landed from elsewhere' : 'the first camps live on wild food'],
    of('farming', 'farming'),
    ['masonry-cities', plan.citiesYears, 'enough heads have lived here to build cities'],
    of('bronze-iron', 'metal'),
    ['navigation', plan.sailsYears, 'they sail their seas'],
    of('steam-industry', 'steam'),
    of('electricity-radio', 'electric'),
    of('orbital-flight', 'orbit'),
    of('interplanetary', 'system'),
    of('stellar-gathering', 'swarm'),
  ];
  return found
    .flatMap(([id, years, cause]) => years === null ? [] : [{ id, elapsedYears: years, reachedMoment: momentAtElapsedYears(originMoment, years), cause }])
    .sort((a, b) => a.elapsedYears - b.elapsedYears);
}

function buildShocks(
  peopleSeed: number,
  originMoment: Moment,
  base: PeopleBaseRecord,
): readonly HistoryShock[] {
  const shocks: HistoryShock[] = [];
  const count = 2 + Math.floor(draw(peopleSeed, 'people.shocks.count') * 3);
  const kinds: readonly HistoryShockKind[] = ['plague', 'famine', 'war-decline'];
  for (let i = 0; i < count; i++) {
    const startYears = Math.round(1300 + i * 2600 + draw(peopleSeed, 'people.shocks.year', i) * 1600);
    const durationYears = Math.round(25 + draw(peopleSeed, 'people.shocks.len', i) * 75);
    const kind = kinds[Math.floor(draw(peopleSeed, 'people.shocks.kind', i) * kinds.length)]!;
    const severityBase = kind === 'war-decline' ? 0.15 + 0.45 * base.society.warRisk : 0.18 + 0.32 * draw(peopleSeed, 'people.shocks.sev', i);
    const severity = clampUnit(severityBase);
    const cause =
      kind === 'plague'
        ? 'dense trade routes spread epidemic disease'
        : kind === 'famine'
          ? 'multi-year harvest shortfall cuts food surplus'
          : 'prolonged conflict disrupts trade and farmland';
    shocks.push({
      kind,
      startYears,
      durationYears,
      severity,
      startMoment: momentAtElapsedYears(originMoment, startYears),
      cause,
    });
  }
  return shocks.sort((a, b) => a.startYears - b.startYears);
}

export function deriveWorldPeople(
  causes: WorldCauses,
  config: PeoplePresenceConfig,
  overrides?: PeopleWorldOverrides,
): WorldPeopleRecord | null {
  const rarity = overrides?.rarityOverride ?? config.peoplesRarity;
  const includeOther = config.includeOtherSocieties ?? false;
  const habitability = isWorldHabitableForPeople(causes, includeOther);
  if (!habitability.fit && !overrides?.forcePresent) return null;

  let peopleSeed: number | null = overrides?.peopleSeed ?? carriedBy(causes.worldSeed, 'peoples', { imagined: 0, peoples: rarity });
  if (peopleSeed === null) {
    if (!overrides?.forcePresent) return null;
    peopleSeed = childOf(causes.worldSeed, 'community', 1);
  }

  const chosen = selectPeopleVariant(
    causes.temperatureK,
    causes.rainMYr,
    causes.waterShare,
    peopleSeed,
    includeOther,
  );
  const baseRecord = overrides?.baseRecord ?? chosen.record;
  const { parents: parentBases, blendWeight } = chosen;

  // source: Earth surface area 4*pi*R^2, land fraction = 1 - waterShare.
  const surfaceAreaM2 = 4 * Math.PI * causes.radiusM * causes.radiusM;
  const totalLandHa = squareMetresToHectares(surfaceAreaM2 * clampUnit(1 - causes.waterShare));
  const arableLandHa = totalLandHa * clampUnit(causes.arableShare);

  // source: OURS, first fields between 3,000 and 13,000 years ago; Earth's were 10,000 to 12,000
  const defaultOriginYearsAgo = 3000 + Math.round(draw(peopleSeed, 'people.origin.ago') * 10000);
  const originMoment =
    overrides?.originMoment ??
    config.referenceOriginMoment ??
    momentAtElapsedYears(0n, -defaultOriginYearsAgo);

  const origin = overrides?.origin ?? habitability.origin;
  const brought: DevelopmentOptions = origin === 'arrived' ? { brings: ARRIVED_WITH } : {};
  const plan = developmentOf(peopleSeed, baseRecord, causes, { ...brought, ...overrides?.development });
  if (plan.nobody) return null;
  const fall = fallOf(plan, { ...USUAL_DANGERS, warRisk: baseRecord.society.warRisk });
  const milestones = buildMilestones(originMoment, origin, plan);
  const shocks = buildShocks(peopleSeed, originMoment, baseRecord);

  return {
    causes,
    bodyAddress: causes.bodyAddress,
    worldSeed: causes.worldSeed,
    peopleSeed,
    origin,
    originReason: overrides?.passage?.why ?? (overrides?.origin === 'arrived' ? 'founded by people who reached this world' : habitability.reason),
    originMoment,
    plan,
    fall,
    baseRecord,
    parentBases,
    blendWeight,
    milestones,
    shocks,
    totalLandHa,
    arableLandHa,
    passage: overrides?.passage,
  };
}
