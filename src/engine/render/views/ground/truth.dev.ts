import { add, cross, dot, len, scale, sub, unit } from '../../../../core/math/vec';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { GroundSays } from './cracks.dev';
import type { DrawnGround } from './drawn.dev';
import { NO_PAGE, normalOf, rayOf, type GroundPicture } from './picture.dev';

export interface Eye { readonly eyeM: Vec3; readonly axes: readonly [right: Vec3, down: Vec3, back: Vec3] }
export interface Gap { readonly pixel: number; readonly gapM: number; readonly gapPx: number; readonly slots: readonly [number, number]; readonly levels: readonly [number, number] }
export function wayOf(picture: GroundPicture, { axes: [right, down, back] }: Eye, pixel: number): Vec3 {
  const [x, y, z] = rayOf(picture, pixel);
  return [0, 1, 2].map(k => x * right[k]! + y * down[k]! + z * back[k]!) as Vec3;
}
// source: ESTIMATE, a tenth of a texel, or of a pixel where that is wider, is more than rounding and less than any gap that shows
const TOLD = .1;

export function groundTruth(picture: GroundPicture, ground: DrawnGround, eye: Eye) {
  const wide = (texelM: number, awayM: number) => TOLD * Math.max(texelM, awayM / picture.focalPx);
  function through(pixel: number) {
    const reachM = picture.page[pixel] === NO_PAGE ? Infinity : picture.awayM[pixel]!, way = wayOf(picture, eye, pixel);
    const hit = ground.under(eye.eyeM, way, Math.min(reachM * (1 - 1e-6), len(eye.eyeM) + ground.radiusM), 0, ({ texelM }, awayM) => wide(texelM, awayM));
    // source: OURS, a ray may dip under the last pixel before it stops, where a page passes into the next
    return hit && reachM - hit.awayM > 2 * Math.max(hit.place.texelM, hit.awayM / picture.focalPx) ? hit : undefined;
  }
  function offM(pixel: number) {
    const p = add(eye.eyeM, scale(wayOf(picture, eye, pixel), picture.awayM[pixel]!)), place = ground.at(unit(p));
    if (!place) return 0;
    const off = len(p) - ground.radiusM - place.altitudeM;
    return Math.abs(off) > 10 * wide(place.texelM, picture.awayM[pixel]!) ? off : 0;
  }
  const says: GroundSays = (pixel, kind) => kind === 'before' ? offM(pixel) !== 0 : !!through(pixel);
  function sunHidden(pixel: number, sun: Vec3, liftTexels: number, startM = 0) {
    return hiddenFrom(add(eye.eyeM, scale(wayOf(picture, eye, pixel), picture.awayM[pixel]!)), sun, liftTexels, startM);
  }
  function hiddenFrom(p: Vec3, sun: Vec3, liftTexels: number, startM: number) {
    const up = unit(p), place = ground.at(up);
    if (!place) return undefined;
    const from = scale(up, ground.radiusM + place.altitudeM + liftTexels * place.texelM);
    return ground.under(from, sun, 2 * ground.radiusM, Math.max(startM, .05 * place.texelM), () => 0);
  }
  function litShare(pixel: number, sun: Vec3, liftTexels: number, side = 4) {
    const n = normalOf(picture, pixel), here = rayOf(picture, pixel), distanceM = picture.awayM[pixel]! * dot(n, here), { axes: [right, down, back] } = eye;
    let lit = 0;
    for (let k = 0; k < side * side; k++) {
      const [x, y, z] = here, off = (m: number) => ((m + .5) / side - .5) / picture.focalPx * -z, ray: Vec3 = [x + off(k % side), y + off(Math.floor(k / side)), z];
      const awayM = distanceM / dot(n, ray), p = [0, 1, 2].map(i => eye.eyeM[i]! + awayM * (ray[0] * right[i]! + ray[1] * down[i]! + ray[2] * back[i]!)) as Vec3;
      if (!hiddenFrom(p, sun, liftTexels, 0)) lit++;
    }
    return lit / side ** 2;
  }
  function gaps(perRim = 8): Gap[] {
    const { eyeM, axes: [right, down, back] } = eye, { widthPx, heightPx, focalPx } = picture, found: Gap[] = [];
    for (const [inside, outside] of ground.rims(perRim)) {
      const a = ground.at(inside), b = ground.at(outside);
      if (!a || !b || a.slot === b.slot) continue;
      const to = sub(scale(inside, ground.radiusM + a.altitudeM), eyeM), aheadM = -dot(to, back), x = widthPx / 2 + focalPx * dot(to, right) / aheadM, y = heightPx / 2 + focalPx * dot(to, down) / aheadM;
      if (aheadM <= 0 || !(x >= 0 && y >= 0 && x < widthPx && y < heightPx)) continue;
      const awayM = len(to), pixel = Math.floor(y) * widthPx + Math.floor(x), gapM = Math.abs(a.altitudeM - b.altitudeM);
      // source: OURS, the pixel shows this rim if what it met lies within some pixels of it
      if (picture.page[pixel] === NO_PAGE || Math.abs(picture.awayM[pixel]! - awayM) > 4 * Math.max(a.texelM, awayM / focalPx)) continue;
      found.push({ pixel, gapM, gapPx: gapM * len(cross(unit(to), inside)) * focalPx / awayM, slots: [a.slot, b.slot], levels: [a.level, b.level] });
    }
    return found.sort((p, q) => q.gapPx - p.gapPx);
  }
  return { gaps, through, offM, says, sunHidden, litShare };
}
