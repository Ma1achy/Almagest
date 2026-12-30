import { failed, succeeded, type Result } from '../../core/result';
import { galaxyAddrKey, soundGalaxy } from '../../names/change/address';
import { LONGEST_WORDS, type ChangeRecord } from '../../names/change/record';
import type { UniverseChanges } from '../../names/change/updates';
import type { Answer, AnswerFault, Take } from '../../universe/address/faces';
import type { GalaxyAt } from '../../universe/address/index';
import type { Moment } from '../../universe/time/clock';
import { written } from '../../universe/time/clock';
import { readSight, SIGHT_WORDS, USUAL_SIGHT, writtenSight, type Sight } from '../../universe/time/sight';
import { SIGHT_FIELD, validateSavingField } from './schema';

export { SIGHT_FIELD };

export function encodeSight(sight: Sight): Result<string, AnswerFault> {
  const encoded = writtenSight(sight);
  if (encoded.length > LONGEST_WORDS) {
    return failed({ kind: 'outside-law', law: SIGHT_FIELD, says: `Saved sight exceeds ${LONGEST_WORDS} characters` });
  }
  const checked = readSight(encoded);
  if (!checked.ok) return failed({ kind: 'outside-law', law: SIGHT_FIELD, says: checked.error.message });
  return succeeded(encoded);
}

export function saveSight(store: UniverseChanges, galaxy: GalaxyAt, sight: Sight): Result<Sight, AnswerFault> {
  if (!soundGalaxy(galaxy)) return failed({ kind: 'outside-law', law: SIGHT_FIELD, says: 'Choose a valid galaxy address' });
  const encoded = encodeSight(sight);
  if (!encoded.ok) return encoded;
  const address = { galaxy };
  if (sight.mode === 'everywhere') {
    store.unset(address, SIGHT_FIELD);
    return succeeded(sight);
  }
  const valid = validateSavingField({ op: 'set', address, field: SIGHT_FIELD, value: encoded.value, since: String(store.clock()), order: 0 });
  if (!valid.ok) return valid;
  store.set(address, SIGHT_FIELD, encoded.value);
  return succeeded(sight);
}

export function sightFromRecords(records: readonly ChangeRecord[], moment?: Moment): Result<Sight, AnswerFault> {
  let latest: ChangeRecord | undefined;
  for (const record of records) {
    if (record.op !== 'set' || record.field !== SIGHT_FIELD) continue;
    if (moment !== undefined && BigInt(record.since) > moment) continue;
    const valid = validateSavingField(record);
    if (!valid.ok) return valid;
    if (!latest || record.order >= latest.order) latest = record;
  }
  if (!latest) return succeeded(USUAL_SIGHT);
  const parsed = readSight(String(latest.value));
  if (!parsed.ok) return failed({ kind: 'outside-law', law: SIGHT_FIELD, says: parsed.error.message });
  return succeeded(parsed.value);
}

export function sightInStore(store: UniverseChanges, galaxy: GalaxyAt, moment?: Moment): Result<Sight, AnswerFault> {
  const { records } = store.atAddress(galaxyAddrKey(galaxy));
  return sightFromRecords(records, moment);
}

export async function sightInFace(take: Take, galaxyAddress: string, moment: Moment): Promise<Answer<Sight>> {
  const changes = await take('changes');
  if (!changes.ok) return changes;
  const answer = await changes.value.of({ address: galaxyAddress, moment });
  if (!answer.ok) return answer;
  return sightFromRecords(answer.value.records, moment);
}

export function describeSight(sight: Sight): string {
  return sight.mode === 'light-stopped'
    ? `${SIGHT_WORDS[sight.mode]} at ${written(sight.stoppedAt.moment)} ticks (${sight.stoppedAt.place.cell.join(',')} Mpc)`
    : SIGHT_WORDS[sight.mode];
}
