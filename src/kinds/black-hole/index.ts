import { attemptAsync, succeeded } from '../../core/result';
import { fetchBytes, unreadable } from '../../core/held-file';
// source: exp/hole-disc, cloud/disc-volume-4
import { DISCS } from '../../universe/systems/stars/hole';
import { DiscTables } from './core';
import { lnStar } from './far';
import { TORN_STAR } from './feed';

import type { HoleDisc } from '../../universe/systems/stars/hole-disc';
export { discOf, gravityM, thinDisc, type HoleDisc } from '../../universe/systems/stars/hole-disc';

let wasm: ReturnType<typeof fetchBytes> | undefined;
export const useCore = (bytes: ArrayBuffer) => { wasm = Promise.resolve(succeeded(bytes)); };
export async function makeTables(r: HoleDisc) {
  const request = wasm ??= fetchBytes('disc core', new URL('./hole-disc.wasm', import.meta.url));
  const file = await request;
  const made = file.ok ? await attemptAsync(() => DiscTables.make(file.value,
    [r.massSun, r.eddington, r.spin, r.outerRg, r.depth, r.height, r.stress, r.cells, r.smallest, r.calm, r.torn, r.seed, Object.keys(DISCS).indexOf(r.state)]),
    unreadable('disc core', 'program')) : file;
  if (!made.ok && wasm === request) wasm = undefined;
  return made;
}

export const reachRg = (r: HoleDisc) => r.state === 'torn' ? 1.02 * TORN_STAR.reach : 1.5 * r.outerRg;
/** Kelvin that nothing in the disc passes as seen: the unit of its light in memory is made from it before anything is filled. */
export const hottest = (r: HoleDisc) => Math.exp(lnStar(r) + 0.3);
export { SHADOW_RG } from '../../universe/systems/stars/hole';
