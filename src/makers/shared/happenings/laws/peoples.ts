import type { Peoples } from '../../../built/settlements/gives';
import type { SystemSpaceWorks } from '../../../built/space-works/levels';
import { steps, YEAR_S } from '../../../../universe/time/clock';
import { overlaps, type Happening, type HappeningLaw } from '../record';

const RARE_S = 1e4 * YEAR_S;

export function peopleHappenings(address: string, peoples: Peoples): HappeningLaw[] {
  const { people } = peoples;
  const milestones: Happening[] = people.milestones.map(milestone => ({
    id: `${address}/people/${people.peopleSeed}/milestone/${milestone.id}`,
    kind: 'milestone',
    label: `Milestone: ${milestone.id.replaceAll('-', ' ')}`,
    start: milestone.reachedMoment,
    peak: milestone.reachedMoment,
    end: milestone.reachedMoment,
    strength: milestone.elapsedYears,
    unit: 'yr',
    why: milestone.cause,
  }));

  const shocks: Happening[] = people.shocks.map((shock, index) => {
    const duration = steps(Math.max(1, shock.durationYears) * YEAR_S);
    return {
      id: `${address}/people/${people.peopleSeed}/shock/${shock.kind}/${index}`,
      kind: 'shock',
      label: `Civilisation shock: ${shock.kind.replaceAll('-', ' ')}`,
      start: shock.startMoment,
      peak: shock.startMoment + duration / 2n,
      end: shock.startMoment + duration,
      strength: shock.severity,
      unit: 'share',
      why: shock.cause,
    };
  });

  if (Number.isFinite(people.fall.years)) {
    const fallAt = people.originMoment + steps(people.fall.years * YEAR_S);
    milestones.push({
      id: `${address}/people/${people.peopleSeed}/fall`,
      kind: 'milestone',
      label: 'Civilisation decline',
      start: fallAt,
      peak: fallAt,
      end: fallAt,
      strength: people.fall.years,
      unit: 'yr',
      why: people.fall.cause,
    });
  }

  const laws: HappeningLaw[] = [];
  if (milestones.length) {
    laws.push({
      kind: 'milestone',
      everyS: RARE_S,
      between: span => ({ happenings: milestones.filter(h => overlaps(h, span)), tooMany: [] }),
    });
  }
  if (shocks.length) {
    laws.push({
      kind: 'shock',
      everyS: 200 * YEAR_S,
      between: span => ({ happenings: shocks.filter(h => overlaps(h, span)), tooMany: [] }),
    });
  }
  return laws;
}

export function workHappenings(address: string, works: SystemSpaceWorks): HappeningLaw | null {
  const all: Happening[] = [];
  for (const { record } of works.stations) {
    const buildSteps = steps(Math.max(0.01, record.buildDurationYears) * YEAR_S);
    all.push({
      id: `${address}/work/${record.id}`,
      kind: 'work',
      label: `Building ${record.name}`,
      start: record.foundedMoment,
      peak: record.foundedMoment + buildSteps,
      end: record.foundedMoment + buildSteps,
      strength: record.totalWetMassKg,
      unit: 'kg',
      why: `space construction of ${record.family.replaceAll('-', ' ')} (${record.name})`,
    });
  }
  for (const { record } of works.greatWorks) {
    const buildSteps = steps(Math.max(0.1, record.buildDurationYears) * YEAR_S);
    all.push({
      id: `${address}/work/${record.id}`,
      kind: 'work',
      label: `Great work: ${record.name}`,
      start: record.foundedMoment,
      peak: record.foundedMoment + buildSteps,
      end: record.foundedMoment + buildSteps,
      strength: record.massNeededKg,
      unit: 'kg',
      why: `megastructure construction of ${record.kind.replaceAll('-', ' ')}`,
    });
  }
  if (!all.length) return null;
  return {
    kind: 'work',
    everyS: 500 * YEAR_S,
    between: span => ({ happenings: all.filter(h => overlaps(h, span)), tooMany: [] }),
  };
}
