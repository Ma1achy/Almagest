import { lightAt, STRIPS, type CoverSeen } from '../../../core/physics/light/sunlight';
import { magnitude, scale, sub, unit, type Vector3 } from '../../../core/math/vec';
import { broken, failed, succeeded, type Result } from '../../../core/result';
import type { Moment } from '../../time/clock';
import { places } from '../orbits/orbit';
import { ownSeed, stars, type StarSystem } from '../record';
import { beat } from './pulse';

interface Eclipse {
  readonly star: string;
  readonly visibleAreaShare: number;
}

type EclipseFault = { readonly kind: 'inside-star'; readonly star: string }
  | { readonly kind: 'observer-position'; readonly observerM: Vector3 };
const toKm = (metres: Vector3): Vector3 => scale(metres, 1e-3);

export function eclipsesAt(system: StarSystem, observerM: Vector3, moment: Moment): Result<readonly Eclipse[], EclipseFault> {
  if (!observerM.every(Number.isFinite)) return failed({ kind: 'observer-position', observerM });
  const positions = places(system, moment);
  const discs = stars(system).map(body => {
    const positionM = positions.get(body.id) ?? broken(`the star ${body.id} has an orbital position`);
    const { wide } = beat(body, ownSeed(system, body), moment);
    const disc: CoverSeen = { at: toKm(sub(positionM, observerM)), radiusKm: body.radius * wide * 1e-3 };
    return { body, disc };
  });
  const inside = discs.find(({ disc }) => magnitude(disc.at) <= disc.radiusKm);
  if (inside) return failed({ kind: 'inside-star', star: inside.body.id });
  return succeeded(discs.filter(row => row.body.temperature > 0).map(({ body, disc }) => {
    const covers = discs.filter(row => row.body !== body).map(row => row.disc);
    const projected = lightAt(unit(disc.at), 0, { ...disc, flux: [1, 1, 1], limb: [0, 0, 0], strips: STRIPS }, covers);
    return { star: body.id, visibleAreaShare: projected.share[0] };
  }));
}
