import { failed, type Result } from '../../../core/result';
import type { AnswerFault, Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import type { Stopped } from './gives';

interface SweepRequest { readonly args: readonly string[]; readonly take: Take; readonly moment: Moment }
type SweepFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export async function sweepVerb({ args, take, moment }: SweepRequest): Promise<Result<Stopped | null, SweepFault>> {
  const [, address, ...words] = args;
  const [x, y, z, dx, dy, dz, radiusM] = words.map(Number);
  if (!address || words.length !== 7 || words.some(word => !word.trim() || !Number.isFinite(Number(word))))
    return failed({ kind: 'usage', say: 'Give an address, three position coordinates, three movement coordinates, and a radius in metres.' });
  const contact = await take('contact');
  if (!contact.ok) return contact;
  const opened = await contact.value.of({ address, moment });
  if (!opened.ok) return opened;
  return opened.value.sweep([x!, y!, z!], [dx!, dy!, dz!], radiusM!);
}
