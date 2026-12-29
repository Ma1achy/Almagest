import { onSite, type KindScene } from '../../engine/scene';
import { type Copy, type Thing, item } from '../../craft/laid/kind';
import { type Crawler, POSES, REPTILES, type Reptile, crawlerLaid, measuredOf } from '../../fauna/reptiles/reptiles';

const all: Crawler[] = (Object.keys(REPTILES) as Reptile[]).flatMap(reptile => Array.from({ length: REPTILES[reptile].poses }, (_, pose) => ({ reptile, pose })));
/** Their makers' eye and sun, as far off as the animal is large. */
export const scenes: readonly KindScene<Thing, Copy>[] = all.map((a): KindScene<Thing, Copy> => {
  const at = () => { const s = measuredOf(a); if (!s) throw new Error(`The size of ${a.reptile} is not known`); return { mid: s[0], r: Math.hypot(...s[1]) }; }, way = [0.68, 0.68, 0.28];
  return { name: `${a.reptile}${POSES[a.reptile] ? ` ${POSES[a.reptile]![a.pose!]}` : ''}`, heavy: true, sun: { heightDeg: 35, azimuthDeg: 30 }, fovDeg: 19, get items() { return [item(0, onSite(0, [0, 0, 0], 0).place as never, crawlerLaid(a))]; }, get eye() { const { mid, r } = at(); return mid.map((v, k) => v + 5 * r * way[k]!) as unknown as [number, number, number]; }, get to() { return at().mid as unknown as [number, number, number]; } };
});
