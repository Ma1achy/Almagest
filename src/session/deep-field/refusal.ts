import { describeInsideFault } from '../../engine/render/deep-field';
import type { InsideFault } from '../../makers/cosmos/interiors/face';
import type { AnswerFault } from '../../universe/address/faces';

export function insideRefusal(fault: InsideFault): AnswerFault {
  return fault.kind === 'material-not-in-yet'
    ? { kind: 'part-not-in-yet', what: fault.material + ' interior' }
    : { kind: 'outside-law', law: 'interior', says: describeInsideFault(fault) };
}
