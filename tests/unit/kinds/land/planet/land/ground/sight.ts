import { len, scale } from '../../../../../../../src/core/math/vec';
import type { Vec3 } from '../../../../../../../src/core/physics/frames/coordinates';
import type { GroundView } from '../../../../../../../src/kinds/land/planet/land/ground/ask';
import { inPicture, overHorizon } from '../../../../../../../src/session/things/wishes';

/** Whether a place of the ground is in the picture, at its own height and over the horizon of the lowest ground that stands. */
export function sight(view: GroundView, radiusM: number, standing: readonly (readonly Vec3[])[]) {
  const lowestKm = Math.min(...standing.map(points => Math.min(...points.map(p => len(p))))) / 1000;
  return (way: Vec3, heightM: number) => { const atKm = (radiusM + heightM) / 1000; return overHorizon(view.eye, way, 0, lowestKm, atKm) && inPicture(view, scale(way, atKm), 0); };
}
