import { onSite, type KindScene } from '../../engine/scene';
import { type Copy, type Thing, item } from '../../makers/craft/laid/kind';
import { livingPlace } from '../../makers/flora/sites/all';
import { laidBetween } from './index';

const PLACE = 'l-taiga', NEAR_M = 4;
let made: ReturnType<typeof item>[] | undefined;
/** What lies between the plants of the taiga within some metres of its old eye, on level ground at the height that has under it. */
function near() {
  const p = livingPlace(PLACE), [ex, ey] = p.foot ?? [0, 0], low = p.base(0, 0), out: ReturnType<typeof item>[] = [];
  for (const { shape, copies } of laidBetween(PLACE)) {
    const l = copies.map((c): Copy => { const m = [...c.m]; m[3]! -= ex; m[7]! -= ey; m[11]! -= low; return { m, tint: c.tint }; }).filter(c => Math.hypot(c.m[3]!, c.m[7]!) < NEAR_M).slice(0, 40);
    if (l.length) out.push(item(out.length, onSite(out.length, [0, 0, 0], 0).place as never, { shape, copies: l }));
  }
  return out;
}
export const scenes: readonly KindScene<Thing, Copy>[] = [
  { name: 'between the spruces', get items() { return made ??= near(); }, eye: [0, -3, 1.6], to: [0, 1, 0], fovDeg: 45, sun: { heightDeg: 40, azimuthDeg: 325 }, like: ['living-places-images/views/taiga-hill'] },
];
