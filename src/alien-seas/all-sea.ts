/**
 * What lives in a world that is all sea (cloud/ocean-world, planet-ocean/src/porter, in Rust: core/): porters, living floats that lift stones and hold up the only land; thirteen animals, each a record of numbers for the one
 * builder of the alien seas; leaves, stalks and gardens. Views are the old pictures' own. Its world, water and light are told by places.ts; its history is not here. Imagined.
 */
import type { LaidMaker } from '../craft/laid/scene';
import { type IsleScene, afloat } from './isles';
import { ALL_SEA_PLACES } from './places';
import { put, reader, seasCore } from './seas';

export const ALL_SEA_ANIMALS = ['rinser', 'glim', 'prybar', 'undertow', 'stairling', 'skimwing', 'hourbell', 'sounder', 'combrower', 'mourner', 'drape', 'ferry', 'picklock'] as const;
export const PORTERS = ['hand', 'sheaf', 'apron', 'stair'] as const;
export { ALL_SEA_PLACES };
export type AllSeaView = `beast ${typeof ALL_SEA_ANIMALS[number]}` | `hand ${typeof PORTERS[number]} porter` | typeof ALL_SEA_PLACES[number];
export const ALL_SEA: readonly AllSeaView[] = [...ALL_SEA_ANIMALS.map(n => `beast ${n}` as const), ...PORTERS.map(n => `hand ${n} porter` as const), ...ALL_SEA_PLACES];
/** Of four islands each is asked for by itself, then what goes free: together they are more than the core's memory holds. */
const APART: Partial<Record<AllSeaView, number>> = { dawn: 5 };
export type AllSeaPart = AllSeaView | `${AllSeaView}/${number}`;
export const allSeaParts = (v: AllSeaView): readonly AllSeaPart[] => APART[v] ? Array.from({ length: APART[v]! }, (_, k) => `${v}/${k}` as const) : [v];
const made = new Map<string, IsleScene>();
/** `err`: pixels of a picture 1920 wide that a shape may be off by; the makers' 0.8 for the sheet of animals, 0.7 for a porter close, 1 for places. */
export function allSeaScene(v: AllSeaPart, err = v.startsWith('beast') ? 0.8 : v.startsWith('hand') ? 0.7 : 1): IsleScene {
  const key = `${v} ${err}`, had = made.get(key); if (had) return had;
  seasCore.drop(); // as `seaLife` does
  const w = seasCore.ask(c => { const n = c.all_sea_life(put(c, v), err); return new Uint32Array(c.memory.buffer, c.at(), n).slice(); }), s = afloat(reader(w)); made.clear(); made.set(key, s); return s;
}
export const allSeaMaker: LaidMaker<{ allSea: AllSeaPart }> = { version: `all-sea-${seasCore.version}`, scene: a => allSeaScene(a.allSea) };
