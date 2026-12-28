import { broken } from '../../../core/result';
import type { DevelopmentStepId } from '../settlements/development';
import type { WorldPeopleRecord } from '../settlements/people';
import type { Years } from '../settlements/units';

export type NetStage = DevelopmentStepId | 'cities' | 'sails';

export interface NetStages {
  since(stage: NetStage): Years | null;
  has(stage: NetStage): boolean;
}

export function netStagesOf({ plan, fall }: WorldPeopleRecord, elapsedYears: Years): NetStages {
  const since = (stage: NetStage): Years | null => {
    const years = stage === 'cities' ? plan.citiesYears : stage === 'sails' ? plan.sailsYears : plan.steps[stage].firstReachedYears;
    return years !== null && years <= elapsedYears && years < fall.years ? years : null;
  };
  return { since, has: stage => since(stage) !== null };
}

export function builtFrom(stages: NetStages, needs: readonly NetStage[] | undefined, asked: Years, inItsYears: (peopleYears: Years) => Years): Years {
  if (!needs) return asked;
  const reached = needs.flatMap(stage => stages.since(stage) ?? []);
  return reached.length ? Math.max(asked, inItsYears(Math.min(...reached))) : broken(`a work is built before its people reached ${needs.join(' or ')}`);
}
