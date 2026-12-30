import { kiloparsecM } from '../../../core/physics/constants';
import { irradianceWm2 } from '../../../core/physics/light/stellar';
import { failed, succeeded } from '../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { placeParts } from '../../../universe/address/place-key';

type DiscPoint = { readonly point: { readonly discKpc?: readonly number[] } };

export const nuclearFlux = {
  id: 'galaxy.nuclearFlux', name: 'Light from the centre before dust', unit: 'W/m²', scale: 'galaxy',
  family: 'physics', shape: 'disc', colour: 'powers of ten', range: 'sample', state: 'used',
  finest: 'outside the disc', cost: 'one history per galaxy', source: 'Nuclear feeding', reads: [], faces: ['hole-records'],
  async from(asked: PlaceAsked, take: Take): Promise<Answer<(site: DiscPoint) => number | undefined>> {
    const parts = placeParts(asked.address);
    if (!parts.ok) return failed({ kind: 'nothing-there', address: asked.address, what: 'a galaxy' });
    const face = await take('hole-records');
    if (!face.ok) return face;
    const found = await face.value.of({ ...asked, address: parts.value.galaxy });
    if (!found.ok) return found;
    const hole = found.value.holes.find(item => item.kind === 'nucleus');
    const now = hole?.history?.at(-1);
    if (!hole?.disc || !now) return failed({ kind: 'part-not-in-yet', what: 'the light of the nucleus' });
    const outerM = hole.disc.outerRg * hole.gravityRadiusM;
    return succeeded(({ point }: DiscPoint) => {
      if (!point.discKpc) return;
      const distanceM = Math.hypot(...point.discKpc) * kiloparsecM;
      if (distanceM > outerM) return irradianceWm2(now.luminosityW, distanceM);
    });
  },
} as const;
