import type { PlaceGround, PlaceWays } from '../../../../makers/life/minds/faces';
import { addVec3, lengthVec3, mixVec3, subVec3, unitFlatVec3, type Vec3M } from '../../../../makers/life/minds/math';
import { OPEN_M } from './ground';

// source: ESTIMATE, a herd that meets water or a cliff looks for a way round it no farther aside than this
const ASIDE_M = [80, -80, 160, -160, 320, -320];

export function herdWays({ openAt }: PlaceGround): PlaceWays {
  const clear = (a: Vec3M, b: Vec3M) => {
    const steps = Math.ceil(lengthVec3(subVec3(b, a)) / OPEN_M);
    for (let i = 1; i < steps; i++) { const p = mixVec3(a, b, i / steps); if (!openAt(p[0], p[1])) return false; }
    return true;
  };
  const round = (from: Vec3M, to: Vec3M): Vec3M[] => {
    if (clear(from, to)) return [from, to];
    const way = subVec3(to, from), aside = unitFlatVec3([-way[1], way[0], 0]), middle = mixVec3(from, to, 0.5);
    const by = ASIDE_M.map(away => addVec3(middle, aside, away)).find(p => openAt(p[0], p[1]) && clear(from, p) && clear(p, to));
    return by ? [from, by, to] : [from, to];
  };
  return { between(fromM, toM) {
    const path = round([fromM[0], fromM[1], 0], [toM[0], toM[1], 0]);
    const legs = path.slice(1).map((to, i) => ({ from: path[i]!, to, longM: lengthVec3(subVec3(to, path[i]!)) }));
    return { lengthM: legs.reduce((sum, { longM }) => sum + longM, 0), readAtDistanceM(distanceM) {
      let left = Math.max(0, distanceM), at = 0;
      while (at < legs.length - 1 && left > legs[at]!.longM) left -= legs[at++]!.longM;
      const { from, to, longM } = legs[at]!;
      return { positionM: mixVec3(from, to, longM > 0 ? Math.min(1, left / longM) : 1), direction: unitFlatVec3(subVec3(to, from)) };
    } };
  } };
}
