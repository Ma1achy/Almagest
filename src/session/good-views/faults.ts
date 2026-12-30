import { unhandled } from '../../core/result';
import type { AnswerFault } from '../../universe/address/faces';

export function viewFaultWords(fault: AnswerFault): string {
  switch (fault.kind) {
    case 'not-in-yet': return `Not in yet: ${fault.face} (${fault.asker})`;
    case 'off': return `${fault.giver} is off in this universe (${fault.face})`;
    case 'circle': return `Face cycle: ${fault.path.join(' -> ')}`;
    case 'not-loaded': return `${fault.face} did not load: ${fault.why}`;
    case 'part-not-in-yet': return `Not in yet: ${fault.what}`;
    case 'nothing-there': return `Nothing there: ${fault.what} at ${fault.address}`;
    case 'outside-law': return `${fault.law}: ${fault.says}`;
    default: return unhandled(fault);
  }
}

export function isUnavailableFault(fault: AnswerFault): boolean {
  return fault.kind === 'not-in-yet' || fault.kind === 'part-not-in-yet' || fault.kind === 'off';
}
