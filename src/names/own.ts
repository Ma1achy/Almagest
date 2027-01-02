import { isFullStar, type ChangeStar } from './change/address';
import { isTile, type ChangeRecord } from './change/record';
import type { UniverseChanges } from './change/updates';
import type { GalaxyAt } from '../universe/address/index';
import type { StarAt, Where } from './place/where';
import type { Named } from './name';
import type { Moment } from '../universe/time/clock';

export interface OwnName { name: string; where: Where & { star: StarAt; body: string } }
export interface NamedPlace { name: string; where: { galaxy: GalaxyAt; star?: ChangeStar; body?: string } }

export const cleanName = (s: string) => Array.from(s.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, 40).join('');

export function namesOf(store: UniverseChanges, galaxy: GalaxyAt, star: StarAt): Record<string, string> {
  return Object.fromEntries(Object.entries(store.systemEdits(galaxy, star) ?? {}).filter((e): e is [string, string] => e[0].endsWith('.name') && typeof e[1] === 'string'));
}
export function namedBy(store: UniverseChanges): OwnName[] {
  return namedPlacesOf(store).flatMap(({ name, where: { galaxy, star, body } }) => star && isFullStar(star) && body ? [{ name, where: { galaxy, star, body } }] : []);
}

export function namedPlacesOf(store: UniverseChanges): NamedPlace[] {
  return store.entries().flatMap(({ record }) => {
    if (!record || isTile(record) || record.op !== 'set' || record.field !== 'name' || typeof record.value !== 'string') return [];
    const { galaxy, star, body, ground, thing } = record.address;
    return !ground && !thing ? [{ name: record.value, where: { galaxy, star, body } }] : [];
  });
}

export function renamed(named: Named, name: unknown): Named {
  return typeof name === 'string' && name ? { name, full: name + named.full.slice(named.name.length) } : named;
}

export function nameAt(records: readonly ChangeRecord[], moment: Moment): string | undefined {
  let name: string | undefined, namedAt: Moment | undefined, order = 0;
  for (const record of records) {
    if (record.op !== 'set' || record.field !== 'name' || typeof record.value !== 'string') continue;
    const since = BigInt(record.since);
    if (since > moment || namedAt !== undefined && (since < namedAt || since === namedAt && record.order <= order)) continue;
    name = record.value;
    namedAt = since;
    order = record.order;
  }
  return name;
}
