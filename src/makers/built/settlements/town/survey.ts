import { failed, succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import { formerTownAt } from '../ruin';
import type { TownPlan } from '../town';
import { momentAtElapsedYears, type Moment, type UnitDir3, type Years } from '../units';
import { findSettlementByAddress, localToSphereDir, type WorldCivilisation } from '../world';

export interface TownSurvey {
  readonly centreDir: UnitDir3;
  readonly town: TownPlan;
  readonly abandoned?: Moment;
  readonly directionAt: typeof localToSphereDir;
  builtAt(year: Years): Moment;
}

export function townSurvey(plan: WorldCivilisation, address: string): Answer<TownSurvey> {
  const { record, snapshot } = plan;
  const abandoned = Number.isFinite(record.fall.years)
    ? momentAtElapsedYears(record.originMoment, record.fall.years) : undefined;
  const measured = (centreDir: UnitDir3, town: TownPlan) => succeeded({
    centreDir, town, abandoned, directionAt: localToSphereDir,
    builtAt: (year: Years) => momentAtElapsedYears(record.originMoment, town.foundedYear + year),
  });
  if (abandoned !== undefined && snapshot.moment >= abandoned) {
    const former = formerTownAt(plan, address);
    if (!former) return failed({ kind: 'nothing-there', address, what: 'a former settlement at this date' });
    return measured(former.region.centreDir, former.town);
  }
  const found = findSettlementByAddress(plan, address);
  if (!found) return failed({ kind: 'nothing-there', address, what: 'a settlement at this date' });
  return measured(found.region.centreDir, found.region.town(found.site));
}
