import { failed, succeeded } from '../../../core/result';
import { atPlace } from '../../../engine/run/fields/addressed';
import { RESOURCE_SURVEY_LEVEL, surfaceCellIndex } from '../../../makers/life/biospheres/fields';
import type { Field, Sample } from '../../../search/field';
import type { Answer, Take } from '../../../universe/address/faces';
import type { DoctorAsk, DoctorLine } from '../../plug/cards';
import { sayFault } from '../../plug/register';
import { TOP_METRE } from './reserves';

export const arableGroundField: Field = {
  id: 'planet.arableGround', name: 'Farmable soil equivalent', unit: 'm²', scale: 'planet', shape: 'globe',
  family: 'chemistry', science: 'geology', range: 'sample', colour: 'linear', state: 'used',
  finest: 'Soil survey region', cost: 'One soil survey per world and date',
  source: 'Weathered soil depth and fertility', reads: ['ground.fertility'], faces: ['minerals'],
  async from(asked, take): Promise<Answer<Sample>> {
    const minerals = await atPlace(take, 'minerals', asked);
    if (!minerals.ok) return minerals;
    const report = minerals.value.survey?.(TOP_METRE);
    if (!report) return failed({ kind: 'part-not-in-yet', what: 'farmable soil area' });
    if (!report.ok) return report;
    return succeeded(({ point }) => point.dir ? report.value.regions[surfaceCellIndex(point.dir, RESOURCE_SURVEY_LEVEL)]?.arableEquivalentM2 : undefined);
  },
};

export async function mineralsDoctor({ address, moment }: DoctorAsk, take?: Take): Promise<DoctorLine> {
  const of = 'minerals', next = 'minerals reserves';
  if (!address || !take) return { of, state: 'late', says: 'Choose a world for the soil and ore survey.', next };
  const minerals = await atPlace(take, 'minerals', { address, moment });
  if (!minerals.ok) return { of, state: 'late', says: sayFault(minerals.error), next };
  const reserves = minerals.value.reserves?.();
  if (!reserves) return { of, state: 'late', says: 'The shallow soil and ore survey is not in yet.', next };
  if (!reserves.ok) return { of, state: 'late', says: sayFault(reserves.error), next };
  return { of, state: 'healthy', says: 'Shallow soil and ore answer at this date.', next };
}
