import { succeeded, type Result } from '../../core/result';
import { cosmicInstantAt } from '../ages/cosmic-time';
import type { Common } from '../common';
import type { Clock, Place } from '../interface';
import type { Moment } from './clock';
import type { TimeLimitFault } from './limit-words';
import { standOf, type Sight } from './sight';

export function clockOf(sight: Sight, moment: Moment, place: Place, how: Common): Result<Clock, TimeLimitFault> {
  const stand = standOf(sight, moment, place), now = cosmicInstantAt(stand.moment, how);
  return now.ok ? succeeded({ etaNow: now.value.etaMpc, s: sight.mode === 'everywhere' ? 0 : 1, origin: stand.place }) : now;
}
