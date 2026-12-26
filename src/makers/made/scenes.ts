/** The makers' own pictures as scenes on a site, for tests and tools. */
import { onSite, type KindScene } from '../../engine/scene';
import { aboutScene, sunsOf } from './core';
import { PICTURES } from './pictures';
import { madeItems, type MadeThing, type Spot } from './things';

/** As a scene of the engine: the maker's eye, lens and sun. Grown when first asked for its things; on a page wait for `madeSoon` before. */
export function madeScene(name: string): KindScene<MadeThing, Spot> {
  const [, line, , picture] = PICTURES.find(p => p[0] === name) ?? (() => { throw new Error(`No picture '${name}'`); })();
  let items: KindScene<MadeThing, Spot>['items'] | undefined;
  const about = () => aboutScene(line), sun = () => { const s = sunsOf(line)[0], [x, y, z] = s ? s.mirrors?.beam ? s.mirrors.axis : s.at : [0, 1, 1]; return { heightDeg: Math.atan2(z, Math.hypot(x, y)) * 180 / Math.PI, azimuthDeg: Math.atan2(x, y) * 180 / Math.PI }; };
  return { name, ...picture && { like: [picture] }, get items() { return items ??= madeItems(line, onSite(0, [0, 0, 0], 0).place); }, get eye() { return about().eye; }, get to() { return about().look; },
    // A lens over a film 36 mm wide; the pictures are 16 by 9, and the opening of a scene is its height.
    get fovDeg() { return 2 * Math.atan(18 / about().lensMm * 9 / 16) * 180 / Math.PI; }, get sun() { return sun(); } };
}
export const madeScenes = (): KindScene<MadeThing, Spot>[] => PICTURES.map(p => madeScene(p[0]));
export { PICTURES };
