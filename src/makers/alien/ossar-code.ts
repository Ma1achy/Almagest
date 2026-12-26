/** What the old place of the Ossar stands on, in one piece (src/makers/flora/old/town.ts): the makers of settlements, and the houses raised for a picture (cloud/dinosaurs, elsewhere/worlds.ts `extra`). */
import * as own from './ossar-code';
import type { V3 } from '../craft/laid/scene';
import { bring } from '../flora/old/town';
import { Scene } from './old/living-ground/kit.ts';
import { palette } from './old/other-peoples/dress';
import type { Town } from './old/other-peoples/grow';
import { raise } from './old/other-peoples/raise';

export { settle } from './old/other-peoples/grow';
export { used } from './old/other-peoples/raise';
export { ossar } from './old/ossar/houses';
/** As fine as the old picture from this eye saw them; z up, on the axes of the town's own land. */
export function houses(t: Town, eye: V3): Scene {
  const sc = new Scene(), Q = palette(sc, 'ossar', { stone: [0.27, 0.25, 0.22], clay: [0.34, 0.255, 0.17], pale: [0.60, 0.57, 0.50] });
  raise(sc, t, Q, { eye: [...eye], pix: 2 * Math.tan(26 * Math.PI / 180) / 1600, fine: 1 }); return sc;
}
bring(own);
