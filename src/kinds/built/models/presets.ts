import { noteFault } from '../../../core/workers/spawn';
import { placedItems } from '../../../makers/built/made/placement';
import { failed, succeeded, type Result } from '../../../core/result';
import { onSite, type KindScene } from '../../../engine/run/things/scene';
import { aboutScene, sunsOf } from '../../../makers/built/made/core';
import { PICTURES } from '../../../makers/built/made/pictures';
import { type MadeThing, type Spot } from '../../../makers/built/made/things';

export function madeScene(name: string): Result<KindScene<MadeThing, Spot>, { kind: 'picture'; name: string }> {
  const found = PICTURES.find(p => p[0] === name);
  if (!found) return failed({ kind: 'picture', name });
  const [, line, , picture] = found;
  let items: KindScene<MadeThing, Spot>['items'] | undefined;
  const about = () => aboutScene(line), sun = () => { const s = sunsOf(line)[0], [x, y, z] = s ? s.mirrors?.beam ? s.mirrors.axis : s.at : [0, 1, 1]; return { heightDeg: Math.atan2(z, Math.hypot(x, y)) * 180 / Math.PI, azimuthDeg: Math.atan2(x, y) * 180 / Math.PI }; };
  return succeeded({ name, ...picture && { like: [picture] }, get items() { return items ??= placedItems(line, onSite(0, [0, 0, 0], 0).place); }, get eye() { return about().eye; }, get to() { return about().look; },
    get fovDeg() { return 2 * Math.atan(18 / about().lensMm * 9 / 16) * 180 / Math.PI; }, get sun() { return sun(); } });
}
export const madeScenes = (names: readonly string[] = PICTURES.map(p => p[0])): KindScene<MadeThing, Spot>[] => names.flatMap(name => {
  const scene = madeScene(name);
  if (scene.ok) return scene.value;
  noteFault(`No picture '${scene.error.name}'. Leaving it out.`);
  return [];
});
export { PICTURES };
