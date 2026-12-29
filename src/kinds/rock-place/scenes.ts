import { onSite, type KindScene } from '../../engine/scene';
import { ROCK_PLACES, rockLamps, rockScene, type RockPlace } from '../../alien/rock-world';
import { item, type Copy, type Thing } from '../../craft/laid/kind';
import { rockLaid } from './index';

const LIKE: Readonly<Record<RockPlace, string>> = { basin: '10-basin-floor', plain: '02-plain', three: '03-boulders-at-rest', person: '04-one-near', build: '05-builders', vent: '06-vent-forest', cliff: '07-living-cliff', hill: '08-hill-of-the-dead', wake: '03-boulders-at-rest' };
/** The scenes have the names of their pictures' files, without what these say of who lives there. */
export const scenes: readonly KindScene<Thing, Copy>[] = ROCK_PLACES.map((p, k) => ({
  name: `place ${k + 1}`, heavy: true, like: [`rock-world-images/${LIKE[p]}`], sun: { heightDeg: -40, azimuthDeg: 200 },
  get items() { return rockLaid(p).map((l, n) => item(n, onSite(n, [0, 0, 0], 0).place as never, l, [], n ? [] : rockLamps(rockScene(p)))); },
  get eye() { return rockScene(p).eye; }, get to() { return rockScene(p).to; }, get fovDeg() { return 360 / Math.PI * Math.atan(Math.tan(rockScene(p).fov * Math.PI / 360) * 10 / 16); },
}));
