import { developmentAt } from '../development';
import { SECOND } from '../../../../universe/time/clock';
import { CRAFT_KEYS, type CraftKey, type MoverKey } from '../records';
import {
  clampUnit,
  elapsedYearsBetween,
  momentAtElapsedYears,
  smoothStep,
  type Moment,
  type Ratio,
  type Years,
} from '../units';
import type {
  CivilisationSnapshot,
  HistoryShock,
  MilestoneId,
  PeopleWorldOverrides,
  WorldPeopleRecord,
} from './index';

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

export function beforeFall(record: WorldPeopleRecord, overrides?: PeopleWorldOverrides): CivilisationSnapshot {
  return evaluateCivilisationAt(record, momentAtElapsedYears(record.originMoment, record.fall.years) - SECOND, overrides);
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
  const landPerHeadHa = foodCapacityHeads > 0 && record.arableLandHa > 0
    ? record.arableLandHa / foodCapacityHeads
    : record.baseRecord.food.landPerHeadHa;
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
  if (record.passage) {
    const { motherStar, founderHeads, shipMassKg, broughtKnowledge, stores } = record.passage;
    reasons.push(`${founderHeads} founders from ${motherStar}, ship mass ${shipMassKg} kg`,
      `knowledge brought: ${broughtKnowledge.join(', ')}`, `${stores.what} not in yet`);
  }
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
