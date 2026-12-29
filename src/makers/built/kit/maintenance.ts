import { remaining } from './exposure';
import { draw } from '../../../core/random/chain';
import { SECOND, window, words, type Moment } from '../../../universe/time/clock';
import { smoothstep01 as smoothStep } from '../../../core/math/smooth';
import { clamp } from '../../../core/math/vec';
import type { Ratio, Years } from '../settlements/units';
import type { AgedElementState, KeeperKind, LifecycleState, NetPartSpec } from '../networks/types';

// source: fixed 6-hour (21600 s) maintenance and breakdown grid on the 96-bit universe clock.
const BREAKDOWN_PIECE_S = 21600;
const BREAKDOWN_WINDOW_TICKS: Moment = BigInt(BREAKDOWN_PIECE_S) * SECOND;

export interface LifecycleInput {
  readonly itemSeed: number;
  readonly builtYear: Years;
  readonly queryYear: Years;
  readonly moment: Moment;
  readonly part: NetPartSpec;
  readonly keeper: KeeperKind;
  readonly civilisationAlive: boolean;
  readonly collapseYears: Years | null;
  readonly reusedAfterYear?: Years | null;
  readonly inSpace?: boolean;
}

export interface LifecycleEvaluation {
  readonly ageYears: Years;
  readonly bestYears: readonly [Years, Years];
  readonly ruinedYear: Years | null;
  readonly reusedYear: Years | null;
  readonly condition: Ratio;
  readonly state: LifecycleState;
  readonly mendAtMoment: Moment | null;
  readonly stillTurning: boolean;
  readonly capacityFactor: Ratio;
}

export interface StampedLifecycle {
  readonly life: LifecycleEvaluation;
  readonly aged: AgedElementState;
}

export function stampAgedElement(input: LifecycleInput): StampedLifecycle {
  const life = evaluateLifecycleAt(input);
  return {
    life,
    aged: {
      keeper: input.keeper,
      builtYear: input.builtYear,
      bestYears: life.bestYears,
      ruinedYear: life.ruinedYear,
      reusedYear: life.reusedYear,
      condition: life.condition,
      state: life.state,
    },
  };
}

export function ruinAgedState(
  aged: AgedElementState,
  ruinedYear: Years,
  condition: Ratio,
): AgedElementState {
  return {
    ...aged,
    keeper: 'abandoned',
    ruinedYear,
    reusedYear: null,
    condition,
    state: 'ruined',
  };
}

function keeperCareFactor(keeper: KeeperKind): number {
  switch (keeper) {
    case 'automated':
      return 1.35;
    case 'crown':
      return 1.25;
    case 'civic':
      return 1.15;
    case 'guild':
      return 1.05;
    case 'reclaimed':
      return 1.0;
    case 'household':
      return 0.9;
    case 'abandoned':
      return 0.22;
  }
}

export function evaluateLifecycleAt(input: LifecycleInput): LifecycleEvaluation {
  const ageYears = Math.max(0, input.queryYear - input.builtYear);
  const warmUpYears = Math.min(10, Math.round(input.part.bestSpanYears * 0.08));
  const bestStart = input.builtYear + warmUpYears;
  const care = keeperCareFactor(input.keeper);
  const effectiveBestSpan = Math.round(input.part.bestSpanYears * care);
  const bestEnd = bestStart + effectiveBestSpan;
  const bestYears: readonly [Years, Years] = [bestStart, bestEnd];

  const effectiveRuinSpan = Math.round(
    input.part.ruinAfterYears * care * (input.part.stoneDurable ? 1.35 : 1.0),
  );
  const naturalRuinYear = input.builtYear + effectiveRuinSpan;
  const collapseRuinYear =
    !input.civilisationAlive && input.collapseYears !== null
      ? input.collapseYears + Math.round((input.part.stoneDurable ? 180 : 35) * (0.6 + 0.6 * draw(input.itemSeed, 'infra.ruin.lag')))
      : null;

  let ruinedYear: Years | null = null;
  if (input.keeper === 'abandoned') {
    ruinedYear = input.builtYear + Math.round(input.part.bestSpanYears * 0.55);
  }
  if (collapseRuinYear !== null) {
    ruinedYear = ruinedYear === null ? collapseRuinYear : Math.min(ruinedYear, collapseRuinYear);
  }
  if (input.keeper === 'abandoned' || !input.civilisationAlive) {
    ruinedYear = ruinedYear === null ? naturalRuinYear : Math.min(ruinedYear, naturalRuinYear);
  }

  const reusedYear =
    input.reusedAfterYear != null && input.queryYear >= input.reusedAfterYear && input.builtYear < input.reusedAfterYear && input.part.stoneDurable && input.civilisationAlive
      ? input.reusedAfterYear
      : null;

  if (ruinedYear !== null && input.queryYear >= ruinedYear && reusedYear === null) {
    const yearsRuined = input.queryYear - ruinedYear;
    const remnantCondition = clamp(0.18 * remaining(yearsRuined, Math.max(80, effectiveRuinSpan * 0.5)), 0, 1);
    return {
      ageYears,
      bestYears,
      ruinedYear,
      reusedYear: null,
      condition: remnantCondition,
      state: 'ruined',
      mendAtMoment: null,
      stillTurning: Boolean(input.inSpace),
      capacityFactor: 0,
    };
  }

  const rawWearAge = reusedYear !== null ? Math.max(0, input.queryYear - reusedYear) : ageYears;
  const activelyOverhauled =
    input.civilisationAlive &&
    input.keeper !== 'abandoned' &&
    input.keeper !== 'household';
  const wearAge = activelyOverhauled && effectiveBestSpan > 0
    ? rawWearAge % Math.round(effectiveBestSpan * 1.25)
    : rawWearAge;
  const pastBest = Math.max(0, wearAge - effectiveBestSpan);
  const decaySpan = Math.max(40, effectiveRuinSpan - effectiveBestSpan);
  const rawCondition = 1 - 0.62 * smoothStep(0, decaySpan, pastBest);
  const jitterCondition = clamp(rawCondition * (0.93 + 0.07 * draw(input.itemSeed, 'infra.cond.jit')), 0, 1);

  const win = window(input.moment, BREAKDOWN_WINDOW_TICKS);
  const [lowWord, highWord] = words(win.number);
  const breakRoll = draw(input.itemSeed ^ lowWord, 'infra.window.break', highWord);
  // source: municipal main break rate ~ 0.15-0.4 breaks/(km*yr) across 1461 six-hour windows/yr when worn below 0.52 condition.
  const breakThreshold = jitterCondition < 0.52 ? (0.52 - jitterCondition) * 0.004 : 0;

  if (breakThreshold > 0 && breakRoll < breakThreshold) {
    const mendShare = 0.25 + 0.6 * (1 - jitterCondition);
    if (input.keeper === 'abandoned' || jitterCondition < 0.16) {
      return {
        ageYears,
        bestYears,
        ruinedYear: Math.round(input.queryYear),
        reusedYear,
        condition: jitterCondition,
        state: 'ruined',
        mendAtMoment: null,
        stillTurning: Boolean(input.inSpace),
        capacityFactor: 0,
      };
    }
    if (win.share < mendShare) {
      const windowStart = win.number * BREAKDOWN_WINDOW_TICKS;
      const mendTicks = BigInt(Math.round(mendShare * BREAKDOWN_PIECE_S)) * SECOND;
      return {
        ageYears,
        bestYears,
        ruinedYear: null,
        reusedYear,
        condition: jitterCondition,
        state: 'failed',
        mendAtMoment: windowStart + mendTicks,
        stillTurning: Boolean(input.inSpace),
        capacityFactor: 0,
      };
    }
  }

  const state: LifecycleState =
    reusedYear !== null
      ? 'reused'
      : jitterCondition < 0.62
        ? 'strained'
        : 'working';

  const capacityFactor = clamp(0.45 + 0.55 * jitterCondition, 0, 1);

  return {
    ageYears,
    bestYears,
    ruinedYear,
    reusedYear,
    condition: jitterCondition,
    state,
    mendAtMoment: null,
    stillTurning: Boolean(input.inSpace),
    capacityFactor,
  };
}
