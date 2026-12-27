import { isTile } from './change/record';
import type { UniverseChanges } from './change/updates';
import type { GalaxyAt, StarAt, Where } from './place/where';

export interface OwnName { name: string; where: Where & { star: StarAt; body: string } }

/** Without signs that cannot be seen and without line breaks. */
export const cleanName = (s: string) => Array.from(s.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, 40).join('');

/** The names given to the bodies of one star, as edits of its system. */
export function namesOf(store: UniverseChanges, galaxy: GalaxyAt, star: StarAt): Record<string, string> {
  return Object.fromEntries(Object.entries(store.systemEdits(galaxy, star) ?? {}).filter((e): e is [string, string] => e[0].endsWith('.name') && typeof e[1] === 'string'));
}
export function namedBy(store: UniverseChanges): OwnName[] {
  return store.entries().flatMap(({ record }) => {
    if (!record || isTile(record) || record.op !== 'set' || record.field !== 'name' || typeof record.value !== 'string') return [];
    const { galaxy, star, body, thing } = record.address;
    return star && body && !thing ? [{ name: record.value, where: { galaxy, star, body } }] : [];
  });
}
