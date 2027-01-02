import { each } from '../../../core/math/geometry/components';
import { add, cross, len, scale, spin, unit, type Vector3 } from '../../../core/math/vec';
import { eastNorth } from '../../../core/physics/frames/stand';
import { packDenseVolume } from '../../../engine/render/volume/clouds/dense';
import { toBall } from '../../../makers/cosmos/strange/radius';
import { alongAxes, placedOver, type Figured } from '../../../makers/land/planet-sites/land/ground/datum-radius';
import type { RisingSteam } from '../../../makers/land/terrain/site';

export interface SurfaceSteam {
  readonly steam: RisingSteam;
  readonly middle: Vector3;
  at(direction: Vector3): readonly [x: number, y: number, here: boolean];
}

export function packSurfaceSteam(world: Figured, { steam, middle, at }: SurfaceSteam, cellM: number, star: Vector3) {
  const { radiusM } = world, ball = toBall(world), up = unit(alongAxes(middle, ball));
  const [east, north] = eastNorth(up), fromBall = ball && each(i => 1 / ball[i]!);
  const leastScale = ball ? Math.min(...ball) : 1, mostScale = ball ? Math.max(...ball) : 1;
  const lowM = Math.min(steam.lowM * leastScale, steam.lowM * mostScale);
  const topM = Math.max(steam.topM * leastScale, steam.topM * mostScale);
  const middleM = alongAxes(placedOver(world, middle, (steam.lowM + steam.topM) / 2), ball);
  const halfSpanM = Math.hypot(steam.halfM * Math.SQRT2 * mostScale / leastScale, (topM - lowM) / 2) + 4 * steam.finestM;
  const box = { leastM: each(i => middleM[i]! - halfSpanM), sizeM: each(() => 2 * halfSpanM) };
  if (fromBall) {
    const halfM = steam.halfM * Math.SQRT2 * mostScale / leastScale;
    return packDenseVolume({ up, halfM, lowM, topM, cellM, column(eastM, northM) {
      const tangentM = add(scale(east, eastM), north, northM), arcM = len(tangentM);
      const direction = unit(alongAxes(spin(up, unit(cross(up, tangentM)), arcM / (radiusM + lowM)), fromBall));
      const [x, y, here] = at(direction), heightScale = len(alongAxes(direction, ball));
      return heightM => here ? 1000 * steam.lossPerM(x, y, heightM / heightScale, cellM / heightScale) : 0;
    } }, radiusM, box, alongAxes(star, ball));
  }

  const stepRad = 1e-6;
  const [midX, midY] = at(middle), [xE, yE] = at(unit(add(middle, east, stepRad))), [xN, yN] = at(unit(add(middle, north, stepRad)));
  const stepM = stepRad * radiusM;
  const xOfE = (xE - midX) / stepM, yOfE = (yE - midY) / stepM;
  const xOfN = (xN - midX) / stepM, yOfN = (yN - midY) / stepM;
  const halfM = steam.halfM * Math.max(Math.abs(xOfE) + Math.abs(yOfE), Math.abs(xOfN) + Math.abs(yOfN));
  return packDenseVolume({ up, halfM, lowM, topM, cellM,
    column(eastM, northM) {
      const x = midX + xOfE * eastM + xOfN * northM, y = midY + yOfE * eastM + yOfN * northM;
      return heightM => 1000 * steam.lossPerM(x, y, heightM, cellM);
    } },
  radiusM, box, star);
}
