import { failed, succeeded, type Result } from '../../../core/result';
import type { VerbAsk, VerbFault } from '../../../session/plug/contract';
import { read, steps, type Moment } from '../../../universe/time/clock';

export function settlementDate({ flags, moment }: Pick<VerbAsk, 'flags' | 'moment'>): Result<Moment, VerbFault> {
  if (flags.at === undefined) return succeeded(moment);
  const seconds = Number(flags.at);
  if (!flags.at.trim() || !Number.isFinite(seconds)) return failed({ kind: 'usage', say: 'Give a clock date in seconds.' });
  const date = read(String(steps(seconds)));
  return date.ok ? date : failed({ kind: 'usage', say: 'Choose a date within the universe clock.' });
}
