import { noteFault } from '../../../core/workers/spawn';
import { madeItems } from './things';

export function placedItems(...request: Parameters<typeof madeItems>) {
  const made = madeItems(...request);
  if (made.ok) return made.value;
  const { line, cause } = made.error;
  noteFault(`Could not make '${line}'. Leaving it out.`, String(cause));
  return [];
}
