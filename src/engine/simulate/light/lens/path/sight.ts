import { add, dot, magnitude, sub } from '../../../../../core/math/vec';
import { failed, succeeded, unhandled } from '../../../../../core/result';
import type { SightMass } from '../../../../../makers/cosmos/galaxy/physics/gives';
import type { Answer } from '../../../../../universe/address/faces';
import { gravityRadius } from '../bend';
import type { LensSight } from '../gives';
import { extendedPath, reachOf, type PathField } from './field';
import { curveTo, pathHole, type PathMass } from './index';

function spherePath(atM: SightMass['offsetM'], gravityM: number, radiusM: number, reachM: PathField['reachM']): PathField {
  return { kind: 'field', at: atM, reachM, turn(fromM, direction) {
    const lengthM = reachM(fromM, direction);
    if (lengthM === 0) return direction;
    const relativeM = sub(atM, fromM);
    const nearestM = Math.max(0, Math.min(dot(relativeM, direction), lengthM));
    if (magnitude(add(relativeM, direction, -nearestM)) <= radiusM) return null;
    return curveTo(gravityM, atM, fromM, direction, lengthM).d;
  } };
}

export function pathFromSight(records: readonly SightMass[], sight: LensSight): Answer<readonly PathMass[]> {
  const masses: PathMass[] = [];
  const reachM = reachOf(sight);
  for (const record of records) {
    const { address, massKg, offsetM, profileInEyeAxes: profile } = record;
    switch (profile.kind) {
      case 'extended':
        masses.push(extendedPath(offsetM, profile, reachM));
        break;
      case 'opaque-sphere':
        masses.push(spherePath(offsetM, gravityRadius(massKg), profile.radiusM, reachM));
        break;
      case 'hole':
        if (sight.metric === 'weak-field') {
          masses.push(spherePath(offsetM, gravityRadius(massKg), 0, reachM));
          break;
        }
        if (!profile.spin) return failed({ kind: 'part-not-in-yet', what: `the spin of the black hole at ${address}` });
        masses.push(pathHole(offsetM, gravityRadius(massKg), profile.spin));
        break;
      default: return unhandled(profile);
    }
  }
  return succeeded(masses);
}
