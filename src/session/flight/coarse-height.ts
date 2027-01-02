import type { Vector3 } from '../../core/math/vec';
import { finestLevel } from '../../core/math/geometry/cube';
import { failed, succeeded } from '../../core/result';
import { siteGridOnly } from '../../makers/land/planet-sites/site-place';
import { groundHeight, world, type Land } from '../../makers/land/planet-sites/land/ground/relief';
import { figureRiseM } from '../../makers/land/planet-sites/land/ground/datum-radius';
import { openVisit } from '../../search/distance/galaxy';
import type { Answer } from '../../universe/address/faces';

export async function coarseHeightM(land: Land, radiusM: number, direction: Vector3): Promise<Answer<number>> {
  const visit = openVisit(), { planet } = land;
  if (!visit || !planet || planet.giant || siteGridOnly(land)) return failed({ kind: 'part-not-in-yet', what: 'coarse ground of this body' });
  const charter = await visit.world('charter', { planet, radiusM });
  return charter.ok ? succeeded(figureRiseM(land.datum, radiusM, direction) + groundHeight(world(land, radiusM, charter.value), finestLevel(radiusM))(direction)) : charter;
}
