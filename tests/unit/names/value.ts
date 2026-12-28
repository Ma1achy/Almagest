import { expect } from 'vitest';
import type { Fault, Result } from '../../../src/core/result';

export function valueOf<T>(result: Result<T, Fault>): T {
  expect(result).toHaveProperty('ok', true);
  if (!result.ok) throw Error(result.error.kind);
  return result.value;
}
