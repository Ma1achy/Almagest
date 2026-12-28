import { expect } from 'vitest';
import type { Result } from '../../../../../src/core/result';
import { findWay, findWayPart } from '../../../../../src/makers/built/ways';

export function sure<T>(answer: Result<T, { readonly kind: string }>): T {
  if (!answer.ok) expect.fail(JSON.stringify(answer.error, (_, x: unknown) => typeof x === 'bigint' ? String(x) : x));
  return answer.value;
}
export const way = (...asked: Parameters<typeof findWay>) => sure(findWay(...asked));
export const wayPart = (...asked: Parameters<typeof findWayPart>) => sure(findWayPart(...asked));
