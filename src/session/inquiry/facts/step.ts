import { unhandled } from '../../../core/result';
import type { Answer, AnswerFault, Face, FaceName, Faces, PlaceAsked, Take } from '../../../universe/address/faces';
import type { FactStep, Reading } from '../gives';

export type Before = Omit<FactStep, 'from'> & { readonly tags?: readonly string[] };

export const reading = (what: string, value: number, unit: string): Reading => ({ what, value, unit });
export const step = (asked: PlaceAsked, stage: string, value: string, numbers: readonly Reading[] = [], reasons: readonly string[] = []): Before =>
  ({ ...asked, stage, value, numbers, reasons });

export async function askOf<F extends FaceName>(take: Take, face: F, asked: PlaceAsked): Promise<Answer<Faces[F] extends Face<infer T> ? T : never>> {
  const found = await take(face);
  if (!found.ok) return found;
  return (found.value as Face<Faces[F] extends Face<infer T> ? T : never>).of(asked);
}

export function missingStep(asked: PlaceAsked, stage: string, fault: AnswerFault): Before {
  switch (fault.kind) {
    case 'not-in-yet': case 'part-not-in-yet': return { ...step(asked, stage, 'not in yet'), fault };
    case 'off': return { ...step(asked, stage, 'Off in this universe'), fault };
    case 'nothing-there': return { ...step(asked, stage, fault.what), fault };
    case 'outside-law': return { ...step(asked, stage, fault.says), fault };
    case 'not-loaded': return { ...step(asked, stage, fault.why), fault };
    case 'circle': return { ...step(asked, stage, fault.path.join(' → ')), fault };
    default: return unhandled(fault);
  }
}
