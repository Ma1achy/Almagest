import { childOf, draw } from '../../../core/chain';
import { carriedBy } from '../../../universe/common';
import { LEAF_OXYGEN, PEOPLE_AGE_GYR } from '../../../universe/systems/air/oxygen';
import { developmentAt, developmentOf, fallOf, USUAL_DANGERS, type DevelopmentOptions, type DevelopmentPlan, type DevelopmentState, type DevelopmentStepId, type Fall, type WorldGives } from '../development';
import { selectPeopleVariant } from './choose';
import {
  CRAFT_KEYS,
  type CraftKey,
  type MoverKey,
  type PeopleBaseRecord,
} from '../records';
import {
  clampUnit,
  elapsedYearsBetween,
  momentAtElapsedYears,
  smoothStep,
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
  readonly gravityMs2: number;
  readonly temperatureK: Kelvin;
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
  readonly rarityOverride?: Ratio;
  readonly populationScale?: number;
  readonly peopleSeed?: number;
  readonly baseRecord?: PeopleBaseRecord;
  readonly development?: DevelopmentOptions;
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

export function isWorldHabitableForPeople(causes: WorldCauses, includeOtherSocieties: boolean): { readonly fit: boolean; readonly origin: 'native' | 'arrived'; readonly reason: string } {
  const temperate = causes.temperatureK >= 255 && causes.temperatureK <= 325 && causes.pressurePa >= 1.5e4 && causes.pressurePa <= 6e5;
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
    ['origin', 0, origin === 'arrived' ? 'they landed from elsewhere' : 'the first fields'],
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

  const brought: DevelopmentOptions = habitability.origin === 'arrived' ? { brings: ARRIVED_WITH } : {};
  const plan = developmentOf(peopleSeed, baseRecord, causes, { ...brought, ...overrides?.development });
  if (plan.nobody) return null;
  const fall = fallOf(plan, { ...USUAL_DANGERS, warRisk: baseRecord.society.warRisk });
  const milestones = buildMilestones(originMoment, habitability.origin, plan);
  const shocks = buildShocks(peopleSeed, originMoment, baseRecord);

  return {
    causes,
    bodyAddress: causes.bodyAddress,
    worldSeed: causes.worldSeed,
    peopleSeed,
    origin: habitability.origin,
    originReason: habitability.reason,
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
  };
}

function shocksAt(shocks: readonly HistoryShock[], elapsedYears: Years): { readonly share: Ratio; readonly active: readonly HistoryShock[] } {
  const active = shocks.filter(s => elapsedYears >= s.startYears && elapsedYears <= s.startYears + s.durationYears);
  const share = shocks.reduce((left, { startYears, durationYears, severity }) => {
    const since = elapsedYears - startYears;
    if (since < 0) return left;
    const lost = since <= durationYears ? smoothStep(0, durationYears, since) : 1 - smoothStep(durationYears, durationYears * 4.2, since);
    return left * (1 - severity * lost);
  }, 1);
  return { share, active };
}

function milestoneYear(record: WorldPeopleRecord, id: MilestoneId): Years {
  return record.milestones.find(m => m.id === id)?.elapsedYears ?? 1e9;
}

export function evaluateCivilisationAt(
  record: WorldPeopleRecord,
  currentMoment: Moment,
  overrides?: PeopleWorldOverrides,
): CivilisationSnapshot {
  const elapsedYears = elapsedYearsBetween(currentMoment, record.originMoment);
  const shaken = shocksAt(record.shocks, elapsedYears);
  const development = developmentAt(record.plan, elapsedYears, record.fall, shaken.share * Math.max(0, overrides?.populationScale ?? 1));
  const zeroCraft = Object.fromEntries(CRAFT_KEYS.map(k => [k, 0])) as Record<CraftKey, number>;

  if (elapsedYears < 0) {
    return {
      bodyAddress: record.bodyAddress,
      peopleSeed: record.peopleSeed,
      moment: currentMoment,
      elapsedYears,
      origin: record.origin,
      alive: false,
      stage: 'pre-origin',
      populationCount: 0,
      foodCapacityHeads: 0,
      localFoodShare: 1,
      importedFoodShare: 0,
      landPerHeadHa: record.baseRecord.food.landPerHeadHa,
      urbanShare: 0,
      rankExponent: record.baseRecord.demography.rankExponent,
      craft: zeroCraft,
      movers: ['foot'],
      powerPerHeadW: 0,
      totalPowerW: 0,
      kardashev: 0,
      development,
      reachedMilestones: [],
      activeShocks: [],
      reasons: ['moment precedes civilisation origin'],
    };
  }

  const reachedMilestones = record.milestones.filter(m => m.elapsedYears <= elapsedYears);
  const latestMilestone = reachedMilestones[reachedMilestones.length - 1]?.id ?? 'origin';

  const yFarm = milestoneYear(record, 'farming');
  const yMetal = milestoneYear(record, 'bronze-iron');
  const yMasonry = milestoneYear(record, 'masonry-cities');
  const yNav = milestoneYear(record, 'navigation');
  const ySteam = milestoneYear(record, 'steam-industry');
  const yElec = milestoneYear(record, 'electricity-radio');
  const yOrbit = milestoneYear(record, 'orbital-flight');
  const yInter = milestoneYear(record, 'interplanetary');

  const ageFactor = (target: Years, span: Years) => smoothStep(target - span * 0.2, target + span, elapsedYears);
  const bCraft = record.baseRecord.craft;
  const craft: Record<CraftKey, number> = {
    earth: clampUnit(0.25 + 0.75 * Math.max(bCraft.earth, ageFactor(yFarm, 250))),
    wood: clampUnit(0.2 + 0.8 * Math.max(bCraft.wood * ageFactor(yFarm, 300), ageFactor(yMasonry, 350))),
    stone: clampUnit(0.15 + 0.85 * ageFactor(yMasonry, 320)),
    brick: clampUnit(0.05 + 0.9 * ageFactor(yMasonry, 450)),
    lime: clampUnit(0.05 + 0.95 * ageFactor(yMasonry, 500)),
    glass: clampUnit(0.02 + 0.98 * ageFactor(ySteam, 280)),
    iron: clampUnit(0.02 + 1.15 * ageFactor(yMetal, 650) * (0.4 + 0.6 * ageFactor(ySteam, 180))),
    concrete: clampUnit(0.95 * ageFactor(ySteam, 180)),
    steel: clampUnit(1.25 * ageFactor(ySteam, 160)),
    beyond: clampUnit(1.8 * ageFactor(yInter, 420)),
  };
  if (craft.steel > craft.iron + 0.3) craft.steel = craft.iron + 0.3;
  if (craft.concrete > 0.5 && craft.lime < 0.3) craft.lime = 0.3;

  const movers: MoverKey[] = ['foot'];
  if (elapsedYears >= yFarm * 0.5) movers.push('pack', 'boat');
  if (craft.wood >= 0.45 && elapsedYears >= yFarm) movers.push('cart');
  if (elapsedYears >= yNav) movers.push('sail');
  if (elapsedYears >= ySteam - 40) movers.push('barge');
  if (elapsedYears >= ySteam && craft.iron >= 0.4) movers.push('train', 'ship');
  if (elapsedYears >= yElec) movers.push('tram', 'car', 'lorry');
  if (elapsedYears >= yOrbit) movers.push('rocket');
  if (record.baseRecord.environment.medium === 'water') movers.push('swim');

  const importedFoodShare =
    elapsedYears >= yInter
      ? 0.35
      : elapsedYears >= ySteam
        ? 0.18 * ageFactor(ySteam, 150)
        : elapsedYears >= yNav
          ? 0.05 * ageFactor(yNav, 200)
          : 0;
  const localFoodShare = 1 - importedFoodShare;
  const { alive, populationHeads: populationCount, foodCapacityHeads } = development;
  const landPerHeadHa = foodCapacityHeads > 0 && record.arableLandHa > 0 ? record.arableLandHa / foodCapacityHeads : record.baseRecord.food.landPerHeadHa;
  const { active: activeShocks } = shaken;
  const stage: CivilisationSnapshot['stage'] = alive ? latestMilestone : 'ruins';

  const urbanShare = clampUnit(
    0.03 +
      0.16 * ageFactor(yMasonry, 350) +
      0.42 * ageFactor(ySteam, 180) +
      0.26 * ageFactor(yElec, 160),
  );
  const rankExponent = Math.max(0.75, Math.min(1.45, record.baseRecord.demography.rankExponent + 0.08 * ageFactor(ySteam, 200)));

  const { totalPowerUsedW: totalPowerW, kardashev } = development.energy;
  const powerPerHeadW = populationCount > 0 ? totalPowerW / populationCount : 0;

  const reasons: string[] = [
    `origin: ${record.origin} (${record.originReason})`,
    `stage: ${stage} at ${elapsedYears.toFixed(0)} yr`,
    ...development.reasons,
    `food capacity: ${foodCapacityHeads} heads (${landPerHeadHa.toFixed(2)} ha/head, ${Math.round(importedFoodShare * 100)}% trade)`,
  ];
  if (activeShocks.length) reasons.push(`active shock: ${activeShocks.map(s => `${s.kind} (${s.cause})`).join('; ')}`);

  return {
    bodyAddress: record.bodyAddress,
    peopleSeed: record.peopleSeed,
    moment: currentMoment,
    elapsedYears,
    origin: record.origin,
    alive,
    stage,
    populationCount,
    foodCapacityHeads,
    localFoodShare,
    importedFoodShare,
    landPerHeadHa,
    urbanShare,
    rankExponent,
    craft,
    movers,
    powerPerHeadW,
    totalPowerW,
    kardashev,
    development,
    reachedMilestones,
    activeShocks,
    reasons,
  };
}
