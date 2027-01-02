import { failed, type Result } from '../../../../core/result';
import type { AnswerFault, Face, PlaceAsked, Take } from '../../../../universe/address/faces';
import { profileOf, type Annulus } from './profile';

export function discProfile(take: Take): Face<readonly Annulus[]> {
  return { async of(asked: PlaceAsked): Promise<Result<readonly Annulus[], AnswerFault>> {
    const face = await take('hole-records');
    if (!face.ok) return face;
    const found = await face.value.of(asked);
    if (!found.ok) return found;
    const { holes } = found.value;
    const hole = holes.find(record => record.address === asked.address) ?? (holes.length === 1 ? holes[0] : undefined);
    if (!hole) return failed({ kind: 'nothing-there', address: asked.address, what: 'one black hole to map' });
    if (!hole.disc) return failed({ kind: 'nothing-there', address: asked.address, what: 'an accretion disc' });
    return profileOf(hole.disc, hole.gravityRadiusM);
  } };
}

declare module '../../../../universe/address/faces' {
  interface Faces { readonly 'disc-profile': Face<readonly Annulus[]> }
}
