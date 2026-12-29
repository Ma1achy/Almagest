import { succeeded } from '../../../core/result';
import type { Answer, Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import { REASON_ENGLISH } from './debug';

export async function inspectStarLife(take: Take, address: string, moment: Moment): Promise<Answer<unknown>> {
  const living = await take('star-life');
  if (!living.ok) return living;
  const answer = await living.value.of({ address, moment });
  if (!answer.ok) return answer;
  const { stage, coverMean, ageYears, origin, sourceWorld, hunter, ancestors, arc, energy, dimmedLuminosityW, lightShareLost, suitability } = answer.value;
  return succeeded({
    address, moment, stage, coverMean, ageYears, origin, sourceWorld, hunter, ancestors, arc, energy,
    dimmedLuminosityW, lightShareLost, why: suitability.reasons.map(reason => REASON_ENGLISH[reason]),
  });
}
