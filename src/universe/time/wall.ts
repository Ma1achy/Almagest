import { succeeded, type Result } from '../../core/result';
import type { Common } from '../common';
import type { Place } from '../interface';
import { firstLightAt, type FirstLight } from './afterglow';
import type { Moment } from './clock';
import type { TimeLimitFault } from './limit-words';
import { standOf, type Sight } from './sight';

export interface Wall extends FirstLight { readonly centre: Place }

export function wallOf(sight: Sight, moment: Moment, place: Place, how: Common): Result<Wall | null, TimeLimitFault> {
  if (sight.mode === 'everywhere') return succeeded(null);
  const stand = standOf(sight, moment, place), found = firstLightAt(stand.moment, how);
  if (!found.ok) return found;
  return succeeded(found.value && { ...found.value, centre: stand.place });
}
