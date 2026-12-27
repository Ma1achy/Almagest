import { SITE, type KindScene } from '../../engine/scene';
import { type FungiCopy, type FungiId, fungiGround, fungiView } from '../../makers/flora/fungi';
import { type Lot, lots } from './index';

/** A whole scene of the old maker, on level ground that stands where its soil does under the middle. The place itself, with its soil, is `fungi-…` and `green-…` (ui/search/by-name.ts). */
function seen(id: FungiId, like: string): KindScene<Lot, FungiCopy> {
  let made: KindScene<Lot, FungiCopy>['items'] | undefined; const v = () => fungiView(id), low = () => fungiGround(id, [0, 0])[0]!, at = (p: readonly number[]) => [p[0]!, p[1]!, p[2]! - low()] as [number, number, number];
  return { name: id.slice(2), heavy: true, like: [like], get items() { return made ??= [...lots(id, { frame: SITE, offset: [0, 0, -low()], turn: [0, 0, 0, 1] }, p => p)]; }, get eye() { return at(v().eye); }, get to() { return at(v().look); },
    get fovDeg() { return 360 / Math.PI * Math.atan(Math.tan(v().fov * Math.PI / 360) * 2 / 3); }, get sun() { const s = v().sun; return { heightDeg: s.heightDeg, azimuthDeg: (450 - s.fromXDeg) % 360 }; } };
}
export const scenes: readonly KindScene<Lot, FungiCopy>[] = [seen('f-agaric', 'fungi-images/rounds/agaric-4'), seen('m-snow', 'no old picture')];
