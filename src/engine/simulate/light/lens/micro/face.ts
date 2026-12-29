import { magnitude, unit } from '../../../../../core/math/vec';
import { failed, succeeded } from '../../../../../core/result';
import type { Answer, Face, Take } from '../../../../../universe/address/faces';
import type { MicrolensEvent, SkyEvents } from './gives';
import { survey } from './survey';

export function skyEvents(take: Take): Face<SkyEvents> {
  return { async of(asked) {
    const lens = await take('lens');
    if (!lens.ok) return lens;
    const at = await lens.value.of(asked);
    if (!at.ok) return at;
    return succeeded({ lensing(from, direction, solidAngleSr, until): Answer<readonly MicrolensEvent[]> {
      const length = magnitude(direction);
      if (!(Number.isFinite(length) && length > 0 && solidAngleSr > 0 && solidAngleSr <= 4 * Math.PI && until > asked.moment)) {
        return failed({ kind: 'outside-law', law: 'microlensing field', says: 'Supply a nonzero direction, up to 4π steradians and a date later than the start.' });
      }
      const catalogue = at.value.localMicrolensTracks?.(from, unit(direction, length), solidAngleSr, until);
      if (catalogue === undefined) return failed({ kind: 'part-not-in-yet', what: 'dated stellar and compact-object tracks along this sightline' });
      return catalogue.ok ? survey(catalogue.value, asked.moment, until) : catalogue;
    } });
  } };
}
