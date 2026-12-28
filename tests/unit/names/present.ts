import { assert } from 'vitest';

export function present<T>(value: T | null): T {
  assert.isNotNull(value);
  return value;
}
