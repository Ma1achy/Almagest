// source: cloud/dinosaurs elsewhere/worlds.ts extra
import * as own from './code';
import type { Vector3 } from '../../../built/craft/laid/scene';
import { bring } from '../../flora/forest/town';
import { Scene } from '../living-ground/kit.ts';
import { palette } from '../town-plans/dress';
import type { Town } from '../town-plans/grow';
import { raise } from '../town-plans/raise';

export { settle } from '../town-plans/grow';
export { used } from '../town-plans/raise';
export { ossar } from './houses';
export function houses(t: Town, eye: Vector3): Scene {
  const sc = new Scene(), Q = palette(sc, 'ossar', { stone: [0.27, 0.25, 0.22], clay: [0.34, 0.255, 0.17], pale: [0.60, 0.57, 0.50] });
  raise(sc, t, Q, { eye: [...eye], pix: 2 * Math.tan(26 * Math.PI / 180) / 1600, fine: 1 }); return sc;
}
bring(own);
