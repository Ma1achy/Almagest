import { ASLANT, type GroundView, type Patch } from './ask';

// source: OURS, a square of ground seen aslant is as large as a square of the same area in the picture, and a page lies as steeply to the eye as the ray that reaches its near edge, and steeper by the slope from its lowest to its highest ground
function shownShare({ eye }: GroundView, radiusKm: number, { mid, reach, low, high }: Patch, unsureKm: number): number {
  const at = radiusKm + (low + high) / 2, to = mid.map((x, i) => eye[i]! - x * at), nearKm = Math.hypot(...to) - reach;
  if (nearKm <= 0) return 1;
  const overKm = Math.abs(to.reduce((sum, x, i) => sum + x * mid[i]!, 0)), riseKm = high - low + 2 * unsureKm;
  return Math.min(1, Math.max(ASLANT, (overKm + riseKm / 2) / nearKm + riseKm / (Math.SQRT2 * reach)));
}

// source: OURS, a square texel seen aslant is as much too wide along the edge of a world as it is too narrow across it where its area counts; under an eye at rest the edge has half of that
export const texelShare = (view: GroundView, radiusKm: number, patch: Patch, unsureKm: number) => shownShare(view, radiusKm, patch, unsureKm) ** (view.fineEdge ? 1 / 4 : 1 / 2);
