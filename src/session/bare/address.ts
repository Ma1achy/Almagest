import { childFrame, PC_PER_KPC, universeFrame } from '../../core/frames';
import type { Opening } from '../../engine/bare-choice';
import { galaxyScale } from '../../makers/galaxy/scene/units';
import { isUniverse } from '../../names/universe';
import { drawnSeed } from '../../universe/address';
import { AddressRows } from '../../universe/address-rows';
import { keyOf, NOW, openCatalogue } from '../../universe/catalogue';
import { spacing } from '../../universe/field';
import { FlatCatalogue } from '../../universe/flat-catalogue';
import { HOME } from '../../universe/home';
import { SCENE_RADIUS } from '../../universe/scene-frames';
import { axesOf, readEntries } from '../../universe/sky';
import { addressOf, galaxyScene } from '../galaxy-scene';

export interface Destination { at: string | null; seed: number; web?: boolean }

/** The galaxy at an address as a scene, and the galaxies round it. */
export function openAddress({ at, seed }: Destination) {
  const start = performance.now();
  if (!isUniverse(seed)) throw Error('Enter a universe seed');
  const address = at === null ? HOME : addressOf(at);
  const sky = openCatalogue({ seed });
  const record = sky.recordNow(address, NOW.etaNow);
  const params = galaxyScene(record.galaxy, drawnSeed(seed, address));
  const axes = axesOf(record.axis, record.turn), unitKpc = galaxyScale(params), key = keyOf(address);
  const scene = childFrame(universeFrame(), { id: 'scene', kind: 'galaxy', unitPc: unitKpc * PC_PER_KPC,
    ...record.place, rotation: axes.flat(), radius: SCENE_RADIUS });
  const opened: Opening = { address: key, params, frames: { scene, known: [scene] }, catalogueMs: { record: performance.now() - start } };
  function* around() {
    const nearby = readEntries(sky.around(record.place, spacing(address.level), NOW), record.place);
    sky.forget(true);
    for (const edit of new FlatCatalogue(() => {}, 0, key, new AddressRows(), nearby, new Set([key]), [0, 0, 0], axes, 1000 / unitKpc).changes()) if (edit) yield edit;
  }
  return { opened, around };
}
