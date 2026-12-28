import { madeRecord } from '../../../core/loading/maker-request';
// source: cloud/ocean-world planet-ocean/src/porter
import type { LaidMaker } from '../../built/craft/laid/scene';
import { type IsleScene, afloat } from './isles';
import { ALL_SEA_PLACES } from './places';
import { put, reader, seasCore } from './core';

export const ALL_SEA_ANIMALS = [
  'rinser', 'glim', 'prybar', 'undertow', 'stairling', 'skimwing', 'hourbell',
  'sounder', 'combrower', 'mourner', 'drape', 'ferry', 'picklock',
] as const;
export const PORTERS = ['hand', 'sheaf', 'apron', 'stair'] as const;
export { ALL_SEA_PLACES };
export type AllSeaView =
  | `beast ${typeof ALL_SEA_ANIMALS[number]}`
  | `hand ${typeof PORTERS[number]} porter`
  | typeof ALL_SEA_PLACES[number];
export const ALL_SEA: readonly AllSeaView[] = [
  ...ALL_SEA_ANIMALS.map(n => `beast ${n}` as const),
  ...PORTERS.map(n => `hand ${n} porter` as const),
  ...ALL_SEA_PLACES,
];
const made = new Map<string, IsleScene>();

export function allSeaScene(
  view: AllSeaView,
  maxErrorPx = view.startsWith('beast') ? 0.8 : view.startsWith('hand') ? 0.7 : 1,
): IsleScene {
  const key = `${view} ${maxErrorPx}`;
  const had = made.get(key);
  if (had) return had;
  seasCore.drop();
  const words = seasCore.ask(c => {
    const count = madeRecord(c.all_sea_life(put(c, view), maxErrorPx), 'all sea life');
    return new Uint32Array(c.memory.buffer, c.at(), count).slice();
  });
  const scene = afloat(reader(words));
  made.clear();
  made.set(key, scene);
  return scene;
}
export const allSeaMaker: LaidMaker<{ allSea: AllSeaView }> = {
  version: `all-sea-${seasCore.version}`,
  scene: a => allSeaScene(a.allSea),
};
