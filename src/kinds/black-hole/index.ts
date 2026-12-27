// source: exp/hole-disc, cloud/disc-volume-4
import { DISCS } from '../../universe/systems/stars/hole';
import { DiscTables } from './core';
import { lnStar } from './far';
import { TORN_STAR } from './feed';

import type { HoleDisc } from '../../universe/systems/stars/hole-disc';
export { discOf, gravityM, thinDisc, type HoleDisc } from '../../universe/systems/stars/hole-disc';

let wasm: Promise<ArrayBuffer> | null = null;
const code = () => wasm ??= fetch(new URL('./hole-disc.wasm', import.meta.url)).then(r => { if (!r.ok) throw new Error(`The disc's core did not come: ${r.status}`); return r.arrayBuffer(); }).catch((e: unknown) => { wasm = null; throw e; });
export const useCore = (bytes: ArrayBuffer) => { wasm = Promise.resolve(bytes); };
export const makeTables = async (r: HoleDisc) => DiscTables.make(await code(), [r.massSun, r.eddington, r.spin, r.outerRg, r.depth, r.height, r.stress, r.cells, r.smallest, r.calm, r.torn, r.seed, Object.keys(DISCS).indexOf(r.state)]);

export const reachRg = (r: HoleDisc) => r.state === 'torn' ? 1.02 * TORN_STAR.reach : 1.5 * r.outerRg;
/** Kelvin that nothing in the disc passes as seen: the unit of its light in memory is made from it before anything is filled. */
export const hottest = (r: HoleDisc) => Math.exp(lnStar(r) + 0.3);
export { SHADOW_RG } from '../../universe/systems/stars/hole';
