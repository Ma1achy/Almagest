import { byName, draw } from '../../../../core/random/chain';
import { failed, type Result } from '../../../../core/result';
import { untouched, type Bases } from './bases';
import type { RecordFault } from '../faults';
import type { DesignRecord, Tint } from '../form';
import { grown } from './grown';
import { chosen, settingOf } from '../places';

export function blend(firstId: string, secondId: string, share: number, seed: number, bases: Bases): Result<DesignRecord, RecordFault> {
  if (!(share >= 0 && share <= 1)) return failed({ kind: 'bad-amount', what: 'A share', value: share });
  const first = bases.original(firstId), second = bases.original(secondId);
  if (!first.ok) return first;
  if (!second.ok) return second;
  const a = first.value, b = second.value;
  if (a.family !== b.family) return failed({ kind: 'unlike-kinds', first: a.id, second: b.id });
  const takes = (key: string) => draw(byName(seed, 'part', key), 'records.blend') < share;
  const numbers: Record<string, number | Tint> = {}, choices: Record<string, string> = {};
  const lent = Object.keys(a.parts).filter(slot => a.parts[slot]!.fits === b.parts[slot]?.fits && takes(slot)).map(slot => ({ slot, from: b.id, fromSlot: slot }));
  for (const [key, handle] of Object.entries(a.numbers)) {
    const other = b.numbers[key];
    if (!other || other.scale !== handle.scale) continue;
    const from = settingOf(a.body, handle), to = settingOf(b.body, other);
    if (typeof from !== 'number' || typeof to !== 'number') continue;
    const mixed = handle.scale === 'factor' ? from * (to / from) ** share : from + (to - from) * share;
    numbers[key] = handle.scale === 'even' && handle.whole ? Math.round(mixed) : mixed;
  }
  for (const [key, theirs] of Object.entries(b.choices)) if (a.choices[key] && takes(key)) choices[key] = chosen(b.body, theirs);
  return grown({ ...untouched(a.id), blended: { with: b.id, share }, lent, numbers, choices }, bases);
}
