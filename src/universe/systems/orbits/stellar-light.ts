import { len, sub } from '../../../core/math/vec';
import { irradianceWm2 } from '../../../core/physics/light/stellar';
import { broken } from '../../../core/result';
import { luminosity, stars, type Body, type StarSystem, type Vector3 } from '../record';

export interface StellarLight {
  readonly star: Body;
  readonly fromStarM: Vector3;
  readonly distanceM: number;
  readonly luminosityW: number;
  readonly fluxWm2: number;
}

export function stellarLightAt(system: StarSystem, where: ReadonlyMap<string, Vector3>, atM: Vector3): StellarLight[] {
  return stars(system).map(star => {
    const positionM = where.get(star.id) ?? broken(`the star ${star.id} has a system position`);
    const fromStarM = sub(atM, positionM);
    const distanceM = len(fromStarM), luminosityW = luminosity(star);
    return { star, fromStarM, distanceM, luminosityW, fluxWm2: irradianceWm2(luminosityW, Math.max(distanceM, star.radius)) };
  });
}
