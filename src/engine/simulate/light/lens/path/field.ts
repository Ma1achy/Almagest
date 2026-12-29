import { across, add, cross, dot, magnitude, scale, sub, unit } from '../../../../../core/math/vec';
import { atan, cbrt, cos, tan } from '../../../../../core/math/det';
import { integrate } from '../../../../../core/math/integration/quadrature';
import { lightSpeedMS } from '../../../../../core/physics/constants';
import type { Vec3 } from '../../../../../core/physics/frames/coordinates';
import type { SightMass } from '../../../../../makers/cosmos/galaxy/physics/gives';
import type { LensSight } from '../gives';

export interface PathField {
  readonly kind: 'field';
  readonly at: Vec3;
  reachM(fromM: Vec3, direction: Vec3): number;
  turn(fromM: Vec3, direction: Vec3): Vec3 | null;
}

export function reachOf(sight: LensSight): PathField['reachM'] {
  return (fromM, direction) => {
    const availableM = sight.farthestM - dot(fromM, sight.direction);
    const forward = dot(direction, sight.direction);
    return availableM > 0 && forward > 0 ? availableM / forward : 0;
  };
}

export function extendedPath(
  atM: Vec3, profile: Extract<SightMass['profileInEyeAxes'], { kind: 'extended' }>,
  reachM: PathField['reachM'],
): PathField {
  return { kind: 'field', at: atM, reachM, turn(fromM, direction) {
    const lengthM = reachM(fromM, direction);
    if (lengthM === 0) return direction;
    const centre = sub(atM, fromM);
    const alongM = dot(centre, direction);
    const acrossM = sub(centre, scale(direction, alongM));
    const spanM = Math.max(magnitude(acrossM), profile.scaleM);
    const lo = atan(-alongM / spanM), hi = atan((lengthM - alongM) / spanM);
    const x = across(direction), y = cross(direction, x);
    // source: central differences balance second-order truncation and rounding at a step proportional to ε^(1/3).
    const stepM = spanM * cbrt(Number.EPSILON);
    const projectedPotential = (offsetM: Vec3, weightM: number) => [
      profile.at(add(offsetM, x, stepM)).potentialM2S2 * weightM,
      profile.at(add(offsetM, x, -stepM)).potentialM2S2 * weightM,
      profile.at(add(offsetM, y, stepM)).potentialM2S2 * weightM,
      profile.at(add(offsetM, y, -stepM)).potentialM2S2 * weightM,
    ];
    const [right, left, above, below] = lo < hi ? integrate(angle => {
      const offsetM = add(scale(acrossM, -1), direction, spanM * tan(angle));
      return projectedPotential(offsetM, spanM / cos(angle) ** 2);
    }, lo, hi) : integrate(fraction => projectedPotential(add(scale(centre, -1), direction, fraction * lengthM), lengthM), 0, 1);
    // source: weak-field general relativity, transverse angle −2/c² times the transverse gradient of the projected potential.
    const factor = 1 / (stepM * lightSpeedMS ** 2);
    return unit(add(add(direction, x, (left! - right!) * factor), y, (below! - above!) * factor));
  } };
}
