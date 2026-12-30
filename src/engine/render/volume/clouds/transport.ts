import { exp } from '../../../../core/math/det';
import { each } from '../../../../core/math/geometry/components';
import { add, dot, scale, type Vector3 } from '../../../../core/math/vec';
import { phaseHg } from '../../../../core/physics/light/phase.twin';
import type { Incident, SunBeam } from '../../../../makers/shared/light/gives';
import { dropMoment } from './scattering';
import type { Medium } from './gives';

export interface Passage {
  readonly opticalDepth: number;
  readonly direct: number;
  readonly down: number;
}

export function through(medium: Medium, lengthM: number): Passage {
  const { extinctionPerKm, cover, rainPerKm, radiusUm, refractiveIndex } = medium;
  const rain = rainPerKm * lengthM / 1000;
  const cloud = extinctionPerKm * lengthM / 1000;
  const opticalDepth = cloud + rain;
  if (!opticalDepth) return { opticalDepth, direct: 1, down: 1 };
  const g = dropMoment(refractiveIndex, radiusUm);
  // source: conservative Eddington two-stream slab, R/T = 3(1-g)τ/4. Average the clear and covered beams after transport.
  const transmit = (depth: number) => 1 / (1 + 0.75 * (1 - g) * depth);
  const direct = exp(-rain) * (cover ? (1 - cover) + cover * exp(-cloud / cover) : 1);
  const down = (1 - cover) * transmit(rain) + (cover ? cover * transmit(rain + cloud / cover) : 0);
  return { opticalDepth, direct, down };
}

export interface LitSample {
  readonly sourceNmgySr: Vector3;
  readonly firstNmgySr: Vector3;
  readonly diffuseNmgySr: Vector3;
  readonly downNmgy: Vector3;
  readonly directNmgy: Vector3;
}

export function scatter(medium: Medium, ray: Vector3, up: Vector3, light: Incident,
  above: Passage, shadows: readonly Passage[], below: Passage, groundNmgy?: Vector3, internalNmgySr?: Vector3): LitSample {
  const g = medium.radiusUm > 0 ? dropMoment(medium.refractiveIndex, medium.radiusUm) : 0;
  let downNmgy = scale(light.skyNmgy, above.down);
  let directNmgy: Vector3 = [0, 0, 0];
  let first: Vector3 = [0, 0, 0];
  function illuminate(beam: SunBeam, path: Passage) {
    const beamNmgy = scale(beam.directNmgy, 1 - beam.shadow);
    const cosine = Math.max(0, dot(up, beam.sun));
    const phase = phaseHg(dot(ray, beam.sun), g);
    first = add(first, beamNmgy, path.direct * phase);
    directNmgy = add(directNmgy, beamNmgy, path.direct * cosine);
    downNmgy = add(downNmgy, beamNmgy, path.down * cosine);
  }
  illuminate(light, shadows[0]!);
  light.others?.forEach((beam, i) => illuminate(beam, shadows[i + 1]!));
  const diffuseNmgySr = diffuseReturns(above, below, downNmgy, directNmgy, groundNmgy);
  const sourceNmgySr = each(i => first[i]! + diffuseNmgySr[i]! + (internalNmgySr?.[i] ?? 0));
  return { sourceNmgySr, firstNmgySr: first, diffuseNmgySr, downNmgy, directNmgy };
}

function diffuseReturns(above: Passage, below: Passage, downNmgy: Vector3, directNmgy: Vector3, groundNmgy?: Vector3): Vector3 {
  // source: adding method for conservative slabs. Sum all returns between the upper and lower halves, then take the mean of both diffuse hemispheres.
  const lower = 1 - below.down, upper = 1 - above.down;
  return each(i => {
    const bounce = groundNmgy ? groundNmgy[i]! * below.down : 0;
    const upward = (lower * downNmgy[i]! + bounce) / (1 - lower * upper);
    const diffuse = downNmgy[i]! - directNmgy[i]! + upper * upward;
    return (diffuse + upward) / (2 * Math.PI);
  });
}
