import { createHash } from 'node:crypto';
import { matching } from '../../../src/app/measure/bench/proof/bits.dev';

export { floatBits } from '../../../src/app/measure/bench/proof/bits.dev';

export function compare<T extends object>(label: string, first: T, second: T) {
  const hash = createHash('sha256');
  matching(label, first, second, (key, expected) => { hash.update(key).update(expected); });
  return hash.digest('hex');
}
