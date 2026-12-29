import type { Family } from '../family';
import { basesOf, type Bases } from './bases';

const familyModules = import.meta.glob<Record<string, unknown>>('../families/**/*.ts', { eager: true });

function isFamily(value: unknown): value is Family {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<Family>;
  return typeof candidate.name === 'string' && typeof candidate.kind === 'string' && Array.isArray(candidate.laws)
    && typeof candidate.originals === 'function' && typeof candidate.handles === 'function'
    && typeof candidate.lent === 'function' && typeof candidate.named === 'function'
    && typeof candidate.build === 'function' && typeof candidate.rough === 'function';
}

function discoveredFamilies(): Family[] {
  const found: Family[] = [], seen = new Set<Family>();
  const add = (value: unknown) => {
    if (isFamily(value) && !seen.has(value)) { seen.add(value); found.push(value); }
  };
  for (const [, mod] of Object.entries(familyModules).sort(([a], [b]) => a < b ? -1 : 1)) {
    for (const [, value] of Object.entries(mod).sort(([a], [b]) => a < b ? -1 : 1)) {
      if (Array.isArray(value)) for (const item of value) add(item);
      else add(value);
    }
  }
  return found;
}

let known: Bases | undefined;
export const designs = (): Bases => known ??= basesOf(discoveredFamilies());
