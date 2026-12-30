import { attemptAsync, succeeded } from '../../../core/result';
import { heldFile, unreadable } from '../../../core/loading/held-file';
// source: exp/hole-disc, cloud/disc-volume-4
import { DISCS } from '../../../universe/systems/stars/hole';
import { DiscTables } from './core';
import { TORN_STAR } from '../../../engine/render/volume/holes/feed';

import type { HoleDisc } from '../../../universe/systems/stars/feeding/hole-disc';
export { discOf, gravityM, thinDisc, type HoleDisc } from '../../../universe/systems/stars/feeding/hole-disc';

const core = heldFile('disc core', () => new URL('./hole-disc.wasm', import.meta.url));
let supplied: ArrayBuffer | undefined;
export const useCore = (bytes: ArrayBuffer) => { supplied = bytes; };
export async function makeTables(r: HoleDisc) {
  const loaded = supplied ? succeeded(supplied) : await core.soon();
  if (!loaded.ok) return loaded;
  const bytes = loaded.value ?? core.loaded();
  return attemptAsync(() => DiscTables.make(bytes,
    [r.massSun, r.eddington, r.spin, r.outerRg, r.depth, r.height, r.stress, r.cells, r.smallest, r.calm, r.torn, r.seed, Object.keys(DISCS).indexOf(r.state)]),
    unreadable('disc core', 'program'));
}

export const reachRg = (r: HoleDisc) => r.state === 'torn' ? 1.02 * TORN_STAR.reach : 1.5 * r.outerRg;
export { hottest } from '../../../engine/render/volume/holes/rows';
export { SHADOW_RG } from '../../../universe/systems/stars/hole';
