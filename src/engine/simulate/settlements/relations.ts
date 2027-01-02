import { failed, succeeded } from '../../../core/result';
import type { StarAnswer } from '../../../makers/built/settlements/people/polities';
import type { Answer, Take } from '../../../universe/address/faces';
import { read, type Moment } from '../../../universe/time/clock';
import { atPlace } from '../../run/fields/addressed';

const TREATY = '@settlements.treatyWith';
const WAR = '@settlements.atWarWith';

interface Agreement {
  readonly side: string;
  readonly kind: 'treaty' | 'war';
  readonly since: Moment;
}

function authority(answer: StarAnswer): string | null {
  return answer.holder?.polity.home.address ?? (answer.snapshot?.alive ? answer.star.address : null);
}

async function entries(take: Take, side: string, other: string, moment: Moment): Promise<Answer<readonly Agreement[]>> {
  const changed = await atPlace(take, 'changes', { address: side, moment });
  if (!changed.ok) return changed;
  const agreements: Agreement[] = [];
  for (const record of changed.value.records) {
    if (record.value !== other || (record.field !== TREATY && record.field !== WAR)) continue;
    const since = read(record.since);
    if (!since.ok) return failed({ kind: 'outside-law', law: 'agreement date', says: since.error.message });
    if (since.value <= moment) agreements.push({ side, kind: record.field === TREATY ? 'treaty' : 'war', since: since.value });
  }
  return succeeded(agreements);
}

export async function relationsAt(take: Take, left: StarAnswer, right: StarAnswer): Promise<Answer<unknown>> {
  const a = authority(left), b = authority(right);
  const pair = { stars: [left.star.address, right.star.address], holders: [a, b], moment: String(left.moment) };
  if (!a || !b) return succeeded({ ...pair, territory: 'unclaimed' });
  if (a === b) return succeeded({ ...pair, territory: 'same people' });
  const first = await entries(take, a, b, left.moment);
  if (!first.ok) return first;
  const second = await entries(take, b, a, left.moment);
  if (!second.ok) return second;
  const agreements = [...first.value, ...second.value].sort((x, y) => x.since < y.since ? -1 : x.since > y.since ? 1 : x.side.localeCompare(y.side));
  const signed = first.value.some(entry => entry.kind === 'treaty') && second.value.some(entry => entry.kind === 'treaty');
  return succeeded({
    ...pair, territory: 'different peoples',
    treaty: signed ? 'signed by both' : agreements.some(entry => entry.kind === 'treaty') ? 'signed by one' : 'none recorded',
    war: agreements.some(entry => entry.kind === 'war') ? 'declared' : 'none recorded',
    agreements: agreements.map(entry => ({ ...entry, since: String(entry.since) })),
  });
}
