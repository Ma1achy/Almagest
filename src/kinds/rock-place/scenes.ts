import { onSite, type KindScene } from '../../engine/scene';
import { ROCK_PLACES, ROUND_S, rockLamps, rockScene, type RockPlace } from '../../makers/alien/rock-world';
import { filmBy, item, moving, type Copy, type Thing } from '../../makers/craft/laid/kind';
import { rockGoing, rockLaid } from './index';

const LIKE: Readonly<Record<RockPlace, string>> = { basin: '10-basin-floor', plain: '02-plain', three: '03-boulders-at-rest', person: '04-one-near', build: '05-builders', vent: '06-vent-forest', cliff: '07-living-cliff', hill: '08-hill-of-the-dead', wake: 'clips/a-boulder-is-somebody.mp4' };
/** The scenes have the names of their pictures' files, without what these say of who lives there. */
export const scenes: readonly KindScene<Thing, Copy>[] = ROCK_PLACES.map((p, k) => ({
  name: `place ${k + 1}`, heavy: true, like: [`rock-world-images/${LIKE[p]}`], sun: { heightDeg: -40, azimuthDeg: 200 },
  get items() { const still = rockLaid(p).map((l, n) => item(n, onSite(n, [0, 0, 0], 0).place as never, l, [], n ? [] : rockLamps(rockScene(p)))); return [...still, ...rockGoing(p).map(({ laid, m }, k) => moving(item(still.length + k, onSite(still.length + k, [0, 0, 0], 0).place as never, laid), filmBy(ROUND_S, m)))]; },
  get eye() { return rockScene(p).eye; }, get to() { return rockScene(p).to; }, get fovDeg() { return 360 / Math.PI * Math.atan(Math.tan(rockScene(p).fov * Math.PI / 360) * 10 / 16); },
}));
