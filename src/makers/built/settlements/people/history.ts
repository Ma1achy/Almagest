import { SECOND } from '../../../../universe/time/clock';
import { evaluateCivilisationAt } from './evaluate';
import type { WorldPeopleRecord } from './index';
import { elapsedYearsBetween, momentAtElapsedYears, type Years } from '../units';

const DATE_COUNT = 20;
const RUIN_AGES_YEARS = [1, 100, 1000, 100_000_000];

function historyYears(record: WorldPeopleRecord): readonly Years[] {
  const end = record.fall.years;
  const reached = Object.values(record.plan.steps).flatMap(step => step.firstReachedYears === null ? [] : [step.firstReachedYears]);
  const lived = [0, end, ...reached, record.plan.citiesYears, record.plan.sailsYears]
    .filter((year): year is number => year !== null && year >= 0 && year <= end);
  const years = [...new Set([-1, ...lived, ...RUIN_AGES_YEARS.map(age => end + age)])].sort((a, b) => a - b);
  while (years.length < DATE_COUNT) {
    let widest = 0, left = -1;
    for (let i = 0; i < years.length - 1; i++) {
      const from = years[i]!, to = years[i + 1]!;
      const width = to - from;
      if (to <= end && width > widest) { left = i; widest = width; }
    }
    const middle = years[left]! + widest / 2;
    years.splice(left + 1, 0, middle);
  }
  return years;
}

export function historyOf(record: WorldPeopleRecord) {
  return historyYears(record).map(years => {
    const nearest = momentAtElapsedYears(record.originMoment, years);
    const date = elapsedYearsBetween(nearest, record.originMoment) < years ? nearest + SECOND : nearest;
    const { development, stage, elapsedYears, reachedMilestones, reasons, populationCount, foodCapacityHeads } = evaluateCivilisationAt(record, date);
    return {
      moment: String(date), elapsedYears, stage, populationCount, foodCapacityHeads,
      active: [...development.active], milestones: reachedMilestones.map(item => item.id),
      energy: development.energy, reasons,
    };
  });
}
