import { failed, succeeded, type Result } from '../../../core/result';
import type { AnswerFault } from '../../../universe/address/faces';
import type { Common } from '../../../universe/common';
import { written, type Moment } from '../../../universe/time/clock';
import { firstLightAt } from '../../../universe/time/afterglow';
import { timeLimitWords } from '../../../universe/time/now';

export function firstLightAsked(moment: Moment, how: Common): Result<object, AnswerFault> {
  const found = firstLightAt(moment, how);
  if (!found.ok) return failed({ kind: 'outside-law', law: 'cosmology', says: timeLimitWords(found.error) });
  return found.value
    ? succeeded({ ...found.value, emitted: written(found.value.emitted), notInYet: 'First light in the picture' })
    : succeeded({ phase: 'before first light' });
}
