import { len, scale, sub, unit } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';

export interface ContactRay {
  readonly fromM: Vec3;
  readonly direction: Vec3;
  readonly reachM: number;
  readonly cellM: number;
}
interface Struck { readonly atM: Vec3 }
interface Swept<H extends Struck> { sweep(atM: Vec3, wayM: Vec3, radiusM: number): Answer<H | null> }

export function contactRay<H extends Struck>(law: string, contact: Answer<Swept<H>>, { fromM, direction, reachM, cellM }: ContactRay): Answer<H & { readonly distanceM: number } | null> {
  if (!fromM.every(Number.isFinite) || !direction.every(Number.isFinite) || !(len(direction) > 0) ||
      !Number.isFinite(reachM) || !(reachM > 0) || !Number.isFinite(cellM) || !(cellM > 0)) {
    return failed({ kind: 'outside-law', law, says: 'Give a finite origin, a nonzero direction, a positive reach and a positive cell size.' });
  }
  if (!contact.ok) return contact;
  const hit = contact.value.sweep(fromM, scale(unit(direction), reachM), 0);
  if (!hit.ok) return hit;
  return succeeded(hit.value && { ...hit.value, distanceM: len(sub(hit.value.atM, fromM)) });
}
