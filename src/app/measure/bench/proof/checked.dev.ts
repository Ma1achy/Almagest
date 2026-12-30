import { broken, type Result } from '../../../../core/result';
import { sayFault, type AnswerFault } from '../../../../universe/address/faces';

export function checked<T>(result: Result<T, { kind: string; message: string } | AnswerFault>): T {
  if (!result.ok) {
    const { error } = result;
    broken('message' in error ? error.message : sayFault(error));
  }
  return result.value;
}
