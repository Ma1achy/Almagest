import { parsecM, solarRadiusM } from '../../../../../core/physics/constants';
import { failed, succeeded } from '../../../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../../../universe/address/faces';
import { placeKey, placeParts } from '../../../../../universe/address/place-key';
import { stellarTrack } from '../../../../../universe/ages/stellar-track';
import { angularDiameterRad } from './angular';
import { apertureForAngleM, DEFAULT_WAVELENGTH_UM } from './glass';

export const neededApertureField = {
  id: 'star.neededApertureM',
  name: 'Aperture to resolve disc',
  unit: 'm',
  scale: 'star',
  family: 'physics',
  shape: 'sun',
  colour: 'powers of ten',
  range: 'sample',
  state: 'used',
  finest: 'one stellar address',
  cost: 'one star-tree and ages lookup',
  source: 'Long lens',
  reads: [],
  faces: ['ages', 'star-tree'],
  async from(asked: PlaceAsked, take: Take): Promise<Answer<() => number>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.star) {
      return failed({ kind: 'nothing-there', address: asked.address, what: 'a star address' });
    }
    const starAddress = placeKey({ galaxy: parts.value.galaxy, star: parts.value.star });
    const treeFace = await take('star-tree');
    if (!treeFace.ok) return treeFace;
    const tree = await treeFace.value.of({ address: parts.value.galaxy, moment: asked.moment });
    if (!tree.ok) return tree;
    if (!tree.value.branches) return failed({ kind: 'part-not-in-yet', what: 'stellar branches' });
    const star = tree.value.branches.star(starAddress);
    if (!star.ok) return star;

    let radiusM = Math.max(
      stellarTrack(star.value.massSun, star.value.ironDex, Math.max(0, star.value.ageGyr)).radiusSuns,
      1e-6,
    ) * solarRadiusM;

    const agesFace = await take('ages');
    if (agesFace.ok) {
      const aged = await agesFace.value.of({ address: asked.address, moment: asked.moment });
      if (aged.ok && aged.value.body && aged.value.body.radius > 0) {
        radiusM = aged.value.body.radius;
      }
    }

    const distanceM = Math.max(2 * radiusM, Math.hypot(...star.value.atPc) * parsecM);
    const angleRad = angularDiameterRad(radiusM, distanceM);
    const apertureM = apertureForAngleM(0.5 * angleRad, DEFAULT_WAVELENGTH_UM);
    return succeeded(() => apertureM);
  },
} as const;
