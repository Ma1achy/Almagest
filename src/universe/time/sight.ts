import type { TimeMode, Eye } from '../ages/seen';
import { failed, succeeded, unhandled, type Result } from '../../core/result';
import { cosmicInstantAt } from '../ages/cosmic-time';
import type { Common } from '../common';
import type { Clock, Place } from '../interface';
import { read, written, type Moment } from './clock';
import type { TimeLimitFault } from './now';

export type Sight =
  | { readonly mode: Exclude<TimeMode, 'light-stopped'> }
  | { readonly mode: 'light-stopped'; readonly stoppedAt: { readonly moment: Moment; readonly place: Place } };

// source: OURS, today's catalogue shows every place at the clock's own date
export const USUAL_SIGHT: Sight = { mode: 'everywhere' };
export const SIGHT_WORDS: Readonly<Record<TimeMode, string>> = {
  everywhere: 'all at once', 'light-running': 'light takes its time', 'light-stopped': 'outward is backward',
};
export type SightFault = { readonly kind: 'no-sight'; readonly text: string; readonly message: string };

export function writtenSight(sight: Sight): string {
  if (sight.mode !== 'light-stopped') return sight.mode;
  const { moment, place } = sight.stoppedAt;
  return `${sight.mode}@${written(moment)}@${place.cell.join(',')}@${place.offset.join(',')}`;
}
export function readSight(text: string): Result<Sight, SightFault> {
  if (text === 'everywhere' || text === 'light-running') return succeeded({ mode: text });
  const bad = failed({ kind: 'no-sight', text, message: 'Choose everywhere, light-running or light-stopped' } as const);
  const [mode, ticks, cells, offsets, more] = text.split('@');
  if (mode !== 'light-stopped' || ticks === undefined || more !== undefined) return bad;
  const moment = read(ticks), numbers = (part = '') => part.split(',').map(word => word.trim() ? Number(word) : NaN);
  const cell = numbers(cells), offset = numbers(offsets);
  if (!moment.ok || cell.length !== 3 || offset.length !== 3 || !cell.every(Number.isSafeInteger) || !offset.every(Number.isFinite)) return bad;
  return succeeded({ mode, stoppedAt: { moment: moment.value, place: { cell: cell as Place['cell'], offset: offset as Place['offset'] } } });
}

export function eyeOf(sight: Sight, moment: Moment, place: Place, how: Common): Eye {
  return { mode: sight.mode, moment, place, how, ...sight.mode === 'light-stopped' && { stoppedAt: sight.stoppedAt } };
}
export function standOf(sight: Sight, moment: Moment, place: Place): { readonly moment: Moment; readonly place: Place } {
  switch (sight.mode) {
    case 'everywhere':
    case 'light-running': return { moment, place };
    case 'light-stopped': return sight.stoppedAt;
    default: return unhandled(sight);
  }
}
export function clockOf(sight: Sight, moment: Moment, place: Place, how: Common): Result<Clock, TimeLimitFault> {
  const stand = standOf(sight, moment, place), now = cosmicInstantAt(stand.moment, how);
  return now.ok ? succeeded({ etaNow: now.value.etaMpc, s: sight.mode === 'everywhere' ? 0 : 1, origin: stand.place }) : now;
}
