import { failed, succeeded, type Result } from '../../../core/result';
import { read, steps, type Moment } from '../../../universe/time/clock';

interface DateFlags {
  readonly flags: Readonly<Record<string, string>>;
  readonly moment: Moment;
}
type UsageFault = { readonly kind: 'usage'; readonly say: string };

export function settlementDate({ flags, moment }: DateFlags): Result<Moment, UsageFault> {
  if (flags.ticks !== undefined) {
    if (flags.at !== undefined) return failed({ kind: 'usage', say: 'Give either ticks or seconds.' });
    const date = read(flags.ticks);
    return date.ok ? date : failed({ kind: 'usage', say: date.error.message });
  }
  if (flags.at === undefined) return succeeded(moment);
  const seconds = Number(flags.at);
  if (!flags.at.trim() || !Number.isFinite(seconds)) return failed({ kind: 'usage', say: 'Give a clock date in seconds.' });
  const date = read(String(steps(seconds)));
  return date.ok ? date : failed({ kind: 'usage', say: 'Choose a date within the universe clock.' });
}
