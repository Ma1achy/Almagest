import { childOf, draw } from '../../core/chain';
import { carriedBy } from '../../universe/common';
import { LEAF_OXYGEN, PEOPLE_AGE_GYR } from '../../universe/systems/oxygen';
import {
  CRAFT_KEYS,
  selectPeopleVariant,
  type CraftKey,
  type MoverKey,
  type PeopleBaseRecord,
} from './records';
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
} from './units';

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
  readonly bodyAddress: string;
  readonly worldSeed: number;
  readonly peopleSeed: number;
  readonly origin: 'native' | 'arrived';
  readonly originReason: string;
  readonly originMoment: Moment;
  readonly collapseYears: Years | null;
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

function buildMilestones(
  peopleSeed: number,
  originMoment: Moment,
  origin: 'native' | 'arrived',
  causes: WorldCauses,
  base: PeopleBaseRecord,
): readonly CivilisationMilestone[] {
  const jitter = (idx: number, span: number) => 1 + (draw(peopleSeed, 'people.milestone.jitter', idx) - 0.5) * 2 * span;
  const oreFactor = 1.25 - 0.5 * clampUnit(causes.oreRichness);
  const waterFactor = 1.15 - 0.35 * clampUnit(causes.waterShare);
  const startSpeed = origin === 'arrived' ? 0.12 : 1.0;

  const schedule: readonly [MilestoneId, Years, string][] = [
    ['origin', 0, origin === 'arrived' ? 'initial outpost landfall' : 'sedentary bands established on fertile ground'],
    ['farming', Math.round(180 * startSpeed * jitter(1, 0.2)), 'domestication of crops and herds stabilizes food surplus'],
    ['bronze-iron', Math.round(720 * startSpeed * oreFactor * jitter(2, 0.2)), 'smelting of local ores enables metal tools and ploughs'],
    ['masonry-cities', Math.round(1150 * startSpeed * jitter(3, 0.2)), 'surplus grain and trade networks sustain walled market cities'],
    ['navigation', Math.round(1480 * startSpeed * waterFactor * jitter(4, 0.2)), 'sailing and harbour works link distant coasts'],
    ['steam-industry', Math.round(2150 * startSpeed * oreFactor * jitter(5, 0.15)), 'coal, iron and heat engines mechanize bulk haulage and mills'],
    ['electricity-radio', Math.round(2270 * startSpeed * jitter(6, 0.12)), 'wired grids and radio link every city on the world'],
    ['orbital-flight', Math.round(2340 * startSpeed * (0.85 + 0.03 * causes.gravityMs2) * jitter(7, 0.1)), 'rockets reach orbit above the atmosphere scale height'],
    ['interplanetary', Math.round(2480 * startSpeed * (1.2 - 0.3 * base.society.planningOrder) * jitter(8, 0.12)), 'orbital refineries, lunar outposts and asteroid mines open'],
    ['stellar-gathering', Math.round(2950 * startSpeed * jitter(9, 0.15)), 'self-replicated solar collectors gather a share of the host star'],
  ];

  const milestones: CivilisationMilestone[] = [];
  let prevYear = -1;
  for (const [id, rawYear, cause] of schedule) {
    const elapsedYears = id === 'origin' ? 0 : Math.max(prevYear + 15, rawYear);
    prevYear = elapsedYears;
    milestones.push({
      id,
      elapsedYears,
      reachedMoment: momentAtElapsedYears(originMoment, elapsedYears),
      cause,
    });
  }
  return milestones;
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
    const startYears = Math.round(260 + i * 520 + draw(peopleSeed, 'people.shocks.year', i) * 320);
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

  let peopleSeed: number | null = carriedBy(causes.worldSeed, 'peoples', { imagined: 0, peoples: rarity });
  if (peopleSeed === null) {
    if (!overrides?.forcePresent) return null;
    peopleSeed = childOf(causes.worldSeed, 'community', 1);
  }

  const { record: baseRecord, parents: parentBases, blendWeight } = selectPeopleVariant(
    causes.temperatureK,
    causes.rainMYr,
    causes.waterShare,
    peopleSeed,
    includeOther,
  );

  // source: Earth surface area 4*pi*R^2, land fraction = 1 - waterShare.
  const surfaceAreaM2 = 4 * Math.PI * causes.radiusM * causes.radiusM;
  const totalLandHa = squareMetresToHectares(surfaceAreaM2 * clampUnit(1 - causes.waterShare));
  const arableLandHa = totalLandHa * clampUnit(causes.arableShare);

  const defaultOriginYearsAgo = 800 + Math.round(draw(peopleSeed, 'people.origin.ago') * 1800);
  const originMoment =
    overrides?.originMoment ??
    config.referenceOriginMoment ??
    momentAtElapsedYears(0n, -defaultOriginYearsAgo);

  const milestones = buildMilestones(peopleSeed, originMoment, habitability.origin, causes, baseRecord);
  const shocks = buildShocks(peopleSeed, originMoment, baseRecord);
  const collapses = draw(peopleSeed, 'people.collapse.chance') < 0.12 + 0.18 * baseRecord.society.warRisk;
  const collapseYears = collapses ? Math.round(2800 + draw(peopleSeed, 'people.collapse.year') * 2400) : null;

  return {
    bodyAddress: causes.bodyAddress,
    worldSeed: causes.worldSeed,
    peopleSeed,
    origin: habitability.origin,
    originReason: habitability.reason,
    originMoment,
    collapseYears,
    baseRecord,
    parentBases,
    blendWeight,
    milestones,
    shocks,
    totalLandHa,
    arableLandHa,
  };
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
  const yStar = milestoneYear(record, 'stellar-gathering');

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

  const techYieldBoost =
    1 +
    1.2 * ageFactor(yFarm, 300) +
    1.1 * ageFactor(yMetal, 400) +
    3.5 * ageFactor(ySteam, 220) +
    4.0 * ageFactor(yElec, 160) +
    6.0 * ageFactor(yInter, 350);
  const landPerHeadHa = Math.max(0.04, record.baseRecord.food.landPerHeadHa / techYieldBoost);
  const importedFoodShare =
    elapsedYears >= yInter
      ? 0.35
      : elapsedYears >= ySteam
        ? 0.18 * ageFactor(ySteam, 150)
        : elapsedYears >= yNav
          ? 0.05 * ageFactor(yNav, 200)
          : 0;
  const localFoodShare = 1 - importedFoodShare;

  const localFoodHeads = Math.floor((record.arableLandHa / landPerHeadHa) * 0.65);
  const rawCarryingCapacity = Math.floor(localFoodHeads / Math.max(0.25, localFoodShare));

  // source: Verhulst logistic growth curve P(t) = K / (1 + ((K - P0) / P0) * exp(-r * t)).
  const initialPop = Math.min(rawCarryingCapacity, record.origin === 'arrived' ? 12000 : 1800);
  const growthRate = Math.max(0.0022, record.baseRecord.demography.annualGrowthRate);
  const logisticDenom = 1 + ((Math.max(initialPop, rawCarryingCapacity) - initialPop) / Math.max(1, initialPop)) * Math.exp(-growthRate * elapsedYears);
  let population = rawCarryingCapacity / logisticDenom;

  const activeShocks: HistoryShock[] = [];
  let shockMultiplier = 1;
  for (const shock of record.shocks) {
    if (elapsedYears < shock.startYears) continue;
    const sinceStart = elapsedYears - shock.startYears;
    const recoveryWindow = shock.durationYears * 3.2;
    if (sinceStart <= shock.durationYears) {
      activeShocks.push(shock);
      const dip = smoothStep(0, shock.durationYears, sinceStart);
      shockMultiplier *= 1 - shock.severity * dip;
    } else if (sinceStart <= shock.durationYears + recoveryWindow) {
      const recovered = smoothStep(shock.durationYears, shock.durationYears + recoveryWindow, sinceStart);
      shockMultiplier *= 1 - shock.severity * (1 - recovered);
    }
  }
  population *= shockMultiplier;

  let alive = true;
  let stage: CivilisationSnapshot['stage'] = latestMilestone;
  if (record.collapseYears !== null && elapsedYears > record.collapseYears) {
    const decay = Math.exp(-(elapsedYears - record.collapseYears) / 35);
    population *= decay;
    if (decay < 1e-6 || population < 25) {
      population = 0;
      alive = false;
      stage = 'ruins';
    }
  }

  if (overrides?.populationScale !== undefined) {
    population *= Math.max(0, overrides.populationScale);
  }
  const foodCapacityHeads = rawCarryingCapacity;
  const populationCount = Math.min(foodCapacityHeads, Math.max(0, Math.round(population)));

  const urbanShare = clampUnit(
    0.03 +
      0.16 * ageFactor(yMasonry, 350) +
      0.42 * ageFactor(ySteam, 180) +
      0.26 * ageFactor(yElec, 160),
  );
  const rankExponent = Math.max(0.75, Math.min(1.45, record.baseRecord.demography.rankExponent + 0.08 * ageFactor(ySteam, 200)));

  // source: historical primary power per capita (~150 W agrarian, ~3 kW industrial, ~12 kW post-industrial, >100 kW spacefaring).
  const powerPerHeadW = alive
    ? 120 +
      280 * ageFactor(yMasonry, 300) +
      3200 * ageFactor(ySteam, 180) +
      8500 * ageFactor(yElec, 160) +
      45000 * ageFactor(yInter, 300) +
      250000 * ageFactor(yStar, 400)
    : 0;
  const totalPowerW = powerPerHeadW * populationCount;
  // source: Sagan (1973) continuous Kardashev index K = (log10(P_W) - 6) / 10.
  const kardashev = totalPowerW > 0 ? Math.max(0, (Math.log10(totalPowerW) - 6) / 10) : 0;

  const reasons: string[] = [
    `origin: ${record.origin} (${record.originReason})`,
    `stage: ${stage} at ${elapsedYears.toFixed(0)} yr`,
    `food capacity: ${foodCapacityHeads} heads (${landPerHeadHa.toFixed(2)} ha/head, ${Math.round(importedFoodShare * 100)}% trade)`,
  ];
  if (activeShocks.length) reasons.push(`active shock: ${activeShocks.map(s => `${s.kind} (${s.cause})`).join('; ')}`);
  if (!alive) reasons.push('civilisation collapsed; earlier towns stand as ruins');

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
    reachedMilestones,
    activeShocks,
    reasons,
  };
}
