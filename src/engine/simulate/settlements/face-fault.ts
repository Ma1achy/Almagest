import { unhandled } from '../../../core/result';
import type { AnswerFault } from '../../../universe/address/faces';

export function answerWords(fault: AnswerFault): string {
  switch (fault.kind) {
    case 'not-in-yet': return fault.face + ' is not in yet';
    case 'part-not-in-yet': return fault.what + ' is not in yet';
    case 'nothing-there': return fault.what + ' is absent';
    case 'outside-law': return fault.says;
    case 'off': return fault.giver + ' is off';
    case 'not-loaded': return fault.face + ': ' + fault.why;
    case 'circle': return fault.path.join(' → ');
    default: return unhandled(fault);
  }
}
