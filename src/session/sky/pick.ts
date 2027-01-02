import type { CameraState } from '../../engine/render/camera/flight/state';
import { KINDS } from '../../universe/census/galaxy';
import type { Address, Place, Vec3 } from '../../universe/interface';
import { pickSpot, spots, type Seen, type Spot, type View } from '../../universe/sky';
import { addressOf } from '../galaxy/address';
import { movePlace } from './motion';

export interface Where { galaxy: Address }
export interface Found { where: Where; key: string; name: [hi: number, lo: number]; kind: string; distance: number; z: number; suns: number }
export type Target = Found & { x: number; y: number; size: number; sceneAt: Vec3 };

const foundOf = (s: Spot, scaleA: number): Found => ({
  where: { galaxy: addressOf(s.seen.key) },
  key: s.seen.key,
  name: s.seen.name,
  kind: KINDS[s.seen.kind] ?? 'galaxy',
  distance: s.distance * scaleA,
  z: s.seen.z,
  suns: s.seen.light[4]! * scaleA ** 2,
});

export function pickGalaxy(
  view: View, drawn: Seen[], hidden: ReadonlySet<string>, scaleA: number,
  x: number, y: number, c: CameraState,
): Found | null {
  const z = c.digitalZoom ?? 1, all = spots(view, drawn);
  const px = c.width / 2 + (x - c.width / 2) / z, py = c.height / 2 + (y - c.height / 2) / z;
  if (all.some(q => hidden.has(q.seen.key) && Math.hypot(q.x - px, q.y - py) < 2.5 * q.size)) return null;
  const s = pickSpot(all.filter(q => !hidden.has(q.seen.key)), px, py);
  return s && foundOf(s, scaleA);
}

export function skyTargets(
  view: View, drawn: Seen[], storeFrom: Place, scaleA: number,
  scenePosition: (at: Place) => Vec3, most: number, c: CameraState,
): Target[] {
  const z = c.digitalZoom ?? 1;
  return spots(view, drawn).sort((a, b) => b.size - a.size).slice(0, most).map(s => ({
    ...foundOf(s, scaleA),
    sceneAt: scenePosition(movePlace(storeFrom, s.seen.at)),
    x: c.width / 2 + (s.x - c.width / 2) * z,
    y: c.height / 2 + (s.y - c.height / 2) * z,
    size: s.size * z,
  }));
}
