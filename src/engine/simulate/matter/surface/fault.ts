import { unhandled } from '../../../../core/result';
import type { AnswerFault } from '../../../../universe/address/faces';

export function surfaceFault(error: AnswerFault) {
  switch (error.kind) {
    case 'nothing-there': return 'No ' + error.what + ' here';
    case 'part-not-in-yet': return error.what + ' not in yet';
    case 'not-in-yet': return error.face + ' not in yet';
    case 'not-loaded': return error.face + ' did not load. ' + error.why;
    case 'outside-law': return error.says;
    case 'off': return error.giver + ' is off';
    case 'circle': return 'Break the cycle through ' + error.path.join(', ');
    default: return unhandled(error);
  }
}
