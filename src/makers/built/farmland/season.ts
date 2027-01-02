import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';

export interface CropRecipe {
  readonly speciesId: string;
  readonly food: 'grain' | 'garden' | 'orchard';
  readonly leastFertility: number;
  readonly workAboveC: number;
  readonly sowAboveC: number;
  readonly frostBelowC: number;
  readonly growthAboveC: number;
  readonly greenAtKDays: number;
  readonly ripeAtKDays: number;
  readonly cutAtKDays: number;
  readonly leaveStubbleS: number;
}

export type CropStage = 'bare' | 'ploughed' | 'sown' | 'green' | 'ripe' | 'cut' | 'flooded';

export interface CropCalendar {
  readonly speciesId: string;
  readonly workMonth: number;
  readonly sowMonth: number;
  readonly greenMonth: number;
  readonly ripeMonth: number;
  readonly cutMonth: number;
  readonly bareMonth: number;
  readonly monthsInYear: number;
}

interface FarmMonth {
  readonly warmthC: number;
  readonly growthKDays: number;
}

function ripening(recipe: CropRecipe, months: readonly FarmMonth[], sowMonth: number, monthsLeft: number) {
  let grownKDays = 0, greenMonth = sowMonth, ripeMonth = sowMonth;
  for (let passed = 0; passed < monthsLeft; passed++) {
    const month = sowMonth + passed;
    const { warmthC, growthKDays } = months[month % months.length]!;
    if (warmthC < recipe.frostBelowC) return undefined;
    const nextKDays = grownKDays + growthKDays;
    if (grownKDays < recipe.greenAtKDays && nextKDays >= recipe.greenAtKDays) greenMonth = month + (recipe.greenAtKDays - grownKDays) / growthKDays;
    if (grownKDays < recipe.ripeAtKDays && nextKDays >= recipe.ripeAtKDays) ripeMonth = month + (recipe.ripeAtKDays - grownKDays) / growthKDays;
    if (nextKDays >= recipe.cutAtKDays) return { greenMonth, ripeMonth, cutMonth: month + (recipe.cutAtKDays - grownKDays) / growthKDays };
    grownKDays = nextKDays;
  }
  return undefined;
}

export function cropCalendar(recipe: CropRecipe, months: readonly FarmMonth[], yearS: number, fertility: number, field: string): Answer<CropCalendar> {
  const steps = [recipe.greenAtKDays, recipe.ripeAtKDays, recipe.cutAtKDays];
  const thresholds = [recipe.leastFertility, recipe.workAboveC, recipe.sowAboveC, recipe.frostBelowC, recipe.growthAboveC, fertility];
  if (!Number.isFinite(yearS) || yearS <= 0 || !months.length || !Number.isFinite(recipe.leaveStubbleS) || recipe.leaveStubbleS < 0
    || !thresholds.every(Number.isFinite)
    || !steps.every((heat, i) => Number.isFinite(heat) && heat > (steps[i - 1] ?? 0))
    || !months.every(({ warmthC, growthKDays }) => Number.isFinite(warmthC) && Number.isFinite(growthKDays) && growthKDays >= 0)) {
    return failed({ kind: 'outside-law', law: 'crop calendar', says: 'Give finite soil and temperature readings, positive year length, nonnegative time under stubble and increasing growth thresholds.' });
  }
  const unavailable = failed({ kind: 'nothing-there', address: field, what: `${recipe.speciesId} in this growing season` });
  if (fertility < recipe.leastFertility) return unavailable;
  const monthsInYear = months.length;
  const coldest = months.reduce((least, now, i) => now.warmthC < months[least]!.warmthC ? i : least, 0);
  const endMonth = coldest + monthsInYear;
  let workMonth: number | undefined;
  for (let month = coldest; month < endMonth; month++) {
    const { warmthC } = months[month % monthsInYear]!;
    if (warmthC < recipe.workAboveC) continue;
    workMonth ??= month;
    if (warmthC < recipe.sowAboveC) continue;
    const grown = ripening(recipe, months, month, endMonth - month);
    if (grown) return succeeded({ ...grown, speciesId: recipe.speciesId, workMonth, sowMonth: month, monthsInYear,
      bareMonth: Math.min(grown.cutMonth + recipe.leaveStubbleS * monthsInYear / yearS, workMonth + monthsInYear) });
  }
  return unavailable;
}

export function cropStage(calendar: CropCalendar, yearTurn: number): CropStage {
  const { monthsInYear, workMonth } = calendar;
  const month = yearTurn * monthsInYear;
  const inCycle = month - monthsInYear * Math.floor((month - workMonth) / monthsInYear);
  if (inCycle < calendar.sowMonth) return 'ploughed';
  if (inCycle < calendar.greenMonth) return 'sown';
  if (inCycle < calendar.ripeMonth) return 'green';
  if (inCycle < calendar.cutMonth) return 'ripe';
  return inCycle < calendar.bareMonth ? 'cut' : 'bare';
}
