import { CELLS } from '../../../../../core/math/geometry/cube';
import { ASLANT, reads, type GroundView, type Patch } from './ask';
import { SIDE } from './under';

const CORNER_TEXELS = CELLS / SIDE;
// source: OURS, the waves of a page of water are worked out in each pixel; its corners give the mean surface and the wind, depth and light of their place
const WATER_COARSER = 2;
// source: ESTIMATE, the shadow of a small cloud or the lee of a hill, the least thing that changes a sea from place to place far from its shore
const FIELD_KM = 0.4;
// source: OURS, half a pixel of a surface moved up or down is not seen
const SAG_PX = 1;
const LEAST_KM = 2e-5;

function facing({ eye }: GroundView, radiusKm: number, { mid, reach, high }: Patch) {
  const to = mid.map((x, i) => eye[i]! - x * (radiusKm + high)), awayKm = Math.hypot(...to);
  return awayKm <= 2 * reach ? 1 : Math.max(ASLANT, to.reduce((sum, x, i) => sum + x * mid[i]!, 0) / awayKm);
}

export function readsWater(view: GroundView, radiusKm: number, floorKm: number, texelPx: number, patch: Patch, texelKm: number, uneven = false): boolean {
  const stepKm = CORNER_TEXELS * texelKm;
  // source: OURS, a square of sea seen aslant is as large as a square of the same area in the picture
  const seenKm = texelKm * Math.sqrt(facing(view, radiusKm, patch));
  if (stepKm > FIELD_KM && reads(view, radiusKm, floorKm, WATER_COARSER * texelPx, patch, seenKm / 2, uneven)) return true;
  // source: the middle of a chord of a ball of radius r lies s^2 / 8r under the ball
  const sagKm = stepKm ** 2 / (8 * radiusKm), overKm = Math.abs(Math.hypot(...view.eye) - radiusKm - patch.high);
  return sagKm * view.focalPx > 0.5 * SAG_PX * Math.max(overKm, LEAST_KM) && reads(view, radiusKm, floorKm, SAG_PX, patch, sagKm, uneven);
}
