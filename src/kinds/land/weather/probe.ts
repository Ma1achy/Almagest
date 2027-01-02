import { each } from '../../../core/math/geometry/components';
import { scale } from '../../../core/math/vec';
import { failed, succeeded } from '../../../core/result';
import type { Clouds } from '../../../engine/render/volume/clouds/gives';
import { weatherSurfaceM } from '../../../makers/shared/particles/cover';
import type { Waters } from '../../../makers/land/waters/gives';
import type { ParticleSpot } from '../../../makers/shared/particles/gives';
import type { Answer } from '../../../universe/address/faces';

export function overSurface(waters: Waters, spot: ParticleSpot): Answer<ParticleSpot> {
  const water = waters.at(spot);
  if (!water.ok) return water;
  return succeeded({ ...spot, heightM: weatherSurfaceM(water.value) + (spot.heightM ?? 0) });
}

interface CloudReading {
  readonly waterKgM3: number;
  readonly iceShare: number;
  readonly extinctionPerKm: number;
  readonly rainPerKm: number;
  readonly radiusUm: number;
  readonly cover: number;
  readonly refractiveIndex: number;
}

export function cloudAt(clouds: Clouds, { radiusM, direction, heightM = 0, cellM }: ParticleSpot, giant = false): Answer<CloudReading> {
  if (radiusM === undefined) return failed({ kind: 'part-not-in-yet', what: 'reference radius of the atmosphere in metres' });
  const at = scale(direction, radiusM + heightM);
  const leastM = each(i => at[i]! - cellM / 2);
  const box = { leastM, mostM: each(i => leastM[i]! + cellM), radiusM, giant };
  const brick = clouds.brick(box, cellM);
  if (!brick.ok) return brick;
  const { waterKgM3, iceShare, extinctionPerKm, rainPerKm, radiusUm, cover, refractiveIndex } = brick.value;
  return succeeded({ waterKgM3: waterKgM3[0]!, iceShare: iceShare[0]!, extinctionPerKm: extinctionPerKm[0]!,
    rainPerKm: rainPerKm[0]!, radiusUm: radiusUm[0]!, cover: cover[0]!, refractiveIndex: refractiveIndex[0]! });
}
