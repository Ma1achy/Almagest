import { failed, succeeded, unhandled, type Result } from '../../../core/result';
import type { AnswerFault, Take } from '../../../universe/address/faces';
import { eclipsesAt } from '../../../universe/systems/stars/eclipses';
import type { Moment } from '../../../universe/time/clock';

type EclipseVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export async function inspectEclipse(
  take: Take, address: string | null, moment: Moment, observer: string | undefined,
): Promise<Result<unknown, EclipseVerbFault>> {
  if (!address) return failed({ kind: 'usage', say: 'Give a star system address or use go star' });
  const coordinates = observer?.split(',').map(part => part.trim() ? Number(part) : NaN);
  if (!coordinates || coordinates.length !== 3 || !coordinates.every(Number.isFinite))
    return failed({ kind: 'usage', say: 'Give --observer as three comma-separated coordinates in system metres' });
  const [x, y, z] = coordinates as [number, number, number];
  const ages = await take('ages');
  if (!ages.ok) return ages;
  const dated = await ages.value.of({ address, moment });
  if (!dated.ok) return dated;
  if (!dated.value.system) return failed({ kind: 'nothing-there', address, what: 'a dated star system' });
  const seen = eclipsesAt(dated.value.system.system, [x, y, z], moment);
  if (seen.ok) return succeeded({ address, moment, observerM: [x, y, z], stars: seen.value });
  const { error } = seen;
  switch (error.kind) {
    case 'observer-position': return failed({ kind: 'usage', say: 'Give a finite observer position in system metres' });
    case 'inside-star': return failed({ kind: 'outside-law', law: 'stellar eclipse', says: 'The observer is inside star ' + error.star });
    default: return unhandled(error);
  }
}
