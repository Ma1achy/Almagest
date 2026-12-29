import { failed, type Result } from '../../../core/result';
import type { AnswerFault, Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import type { Holes } from './gives';

type HolesFault = AnswerFault | { kind: 'usage'; say: string };

export async function holesAsked(place: string | null, moment: Moment, take: Take): Promise<Result<Holes, HolesFault>> {
  if (!place) return failed({ kind: 'usage', say: 'Choose a galaxy, star system or black hole address.' });
  const holes = await take('hole-records');
  return holes.ok ? holes.value.of({ address: place, moment }) : holes;
}
