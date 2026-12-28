import { broken, type Result } from '../../../../core/result';

export function checked<T>(result: Result<T, { kind: string; message: string }>): T {
  if (!result.ok) broken(result.error.message);
  return result.value;
}
