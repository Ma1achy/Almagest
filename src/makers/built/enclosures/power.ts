import { failed, succeeded } from '../../../core/result';
import type { Answer, Face, Faces } from '../../../universe/address/faces';
import { read, seconds, type Moment } from '../../../universe/time/clock';
import type { EnclosurePower, EnclosureSite } from './gives';

export const POWER_CHANGE = '@enclosures.power';
export const BREACH_CHANGE = '@enclosures.seal';
export const CUT_POWER_W = 0;

type Changes = Faces['changes'] extends Face<infer Reading> ? Reading : never;

export function stoppedAt({ cutAt, breachAt }: Pick<EnclosurePower, 'cutAt' | 'breachAt'>, left?: Moment) {
  let stopped = left;
  for (const date of [cutAt, breachAt]) if (date !== undefined && (stopped === undefined || date < stopped)) stopped = date;
  return stopped;
}

export function powerAt(site: EnclosureSite, changes: Changes, moment: Moment): Answer<EnclosurePower> {
  let cutAt: Moment | undefined, breachAt: Moment | undefined;
  for (const record of changes.records) {
    const field = record.field;
    if (field !== POWER_CHANGE && field !== BREACH_CHANGE) continue;
    if (record.op !== 'set' || record.value !== 0)
      return failed({ kind: 'outside-law', law: field, says: 'Set the remaining power or seal share to zero.' });
    const since = read(record.since);
    if (!since.ok) return failed({ kind: 'outside-law', law: field, says: since.error.message });
    if (field === POWER_CHANGE) {
      if (cutAt === undefined || since.value < cutAt) cutAt = since.value;
    } else if (breachAt === undefined || since.value < breachAt) breachAt = since.value;
  }
  if (breachAt !== undefined && !site.onPower)
    return failed({ kind: 'part-not-in-yet', what: 'shell damage for this work' });
  const stopped = stoppedAt({ cutAt, breachAt }, site.lostAt);
  const history = { ...cutAt !== undefined && { cutAt }, ...breachAt !== undefined && { breachAt } };
  if (stopped !== undefined && stopped <= moment)
    return succeeded({ ...history, powerW: CUT_POWER_W, working: false, withoutPowerS: seconds(moment - stopped) });
  return succeeded({ powerW: site.powerW, working: site.working, ...history });
}
