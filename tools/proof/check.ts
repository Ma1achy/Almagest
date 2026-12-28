import { createHash } from 'node:crypto';
import { matching } from './bits';

export { floatBits } from './bits';

export function compare<T extends object>(label: string, first: T, second: T) {
  const hash = createHash('sha256');
  matching(label, first, second, (key, expected) => { hash.update(key).update(expected); });
  return hash.digest('hex');
}
