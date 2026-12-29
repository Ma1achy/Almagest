import { failed, succeeded, type Result } from '../../core/result';
import type { Eye } from '../../universe/ages/seen';
import type { Place } from '../../universe/interface';
import { read, type Moment } from '../../universe/time/clock';
import type { VerbAsk, VerbFault } from '../plug/contract';

export function observationEye(
  { flags, how, moment }: VerbAsk,
  placeAt: (time: Moment) => Result<Place, VerbFault>,
): Result<Eye, VerbFault> {
  const mode = flags.mode ?? 'light-running';
  if (mode !== 'everywhere' && mode !== 'light-running' && mode !== 'light-stopped') {
    return failed({ kind: 'usage', say: 'Choose everywhere, light-running or light-stopped' });
  }
  if (mode === 'light-stopped' && flags.stopped === undefined) {
    return failed({ kind: 'usage', say: 'Give the clock ticks where light stopped with --stopped' });
  }
  if (mode !== 'light-stopped' && flags.stopped !== undefined) {
    return failed({ kind: 'usage', say: 'Use --stopped with --mode light-stopped' });
  }
  const anchor = flags.stopped === undefined ? succeeded(moment) : read(flags.stopped);
  if (!anchor.ok) return failed({ kind: 'usage', say: anchor.error.message });
  const place = placeAt(anchor.value);
  if (!place.ok) return place;
  return succeeded({
    how, mode, moment, place: place.value,
    ...mode === 'light-stopped' && { stoppedAt: { moment: anchor.value, place: place.value } },
  });
}
