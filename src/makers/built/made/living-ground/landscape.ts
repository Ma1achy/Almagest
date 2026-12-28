// source: cloud/buildings 18d744f11 living-ground/scenes.ts
import { scene } from '../../../life/alien/living-ground/scenes';
import { LAST } from '../../../life/flora/places';
import { grassColour, type Setup } from '../../../life/flora/places/setup';
import { Scene } from './kit';
import { ground } from './ground';
import { draw } from './trees';
import { water } from './water';
import { lean } from './plants/sway';

export function landscape(setup: Setup) {
  const { wind } = setup;
  const sway: Setup['sway'] = wind ? (x, y, height) => lean(wind.at, x, y, wind.t, height) : setup.sway;
  return scene({ ...setup, sway }, { scene: new Scene(), draw, ground, water, grass: grassColour, last: LAST });
}
