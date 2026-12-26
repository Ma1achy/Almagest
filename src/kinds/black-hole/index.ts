/**
 * Disc of gas round a fed black hole: every bit of it a black body at its own temperature, seen on bent rays. From exp/hole-disc (offline form: cloud/disc-volume-4).
 * The disc's numbers come from its Rust core (core/, hole-disc.wasm); src/kinds/black-hole/shaders/disc.wgsl is its gas; layer.ts draws it.
 */
import { DISCS, gravityRadius, type DiscState } from '../../universe/systems/hole';
import { SUN_KG } from '../../universe/systems/record';
import { DiscTables } from './core';
import { lnStar } from './far';
import { TORN_STAR } from './feed';

/** Lengths in GM/c^2. The inner edge is not stored: it follows from the spin. */
export interface HoleDisc { massSun: number; spin: number; eddington: number; outerRg: number; depth: number; height: number; stress: number; cells: number; smallest: number; calm: number; torn: number; seed: number; state: DiscState }
export const gravityM = (massSun: number) => gravityRadius(massSun * SUN_KG);
/** The thin glowing disc of long wound threads (cloud/disc-volume-4). Depth, height and lumps are chosen, not yet a law of the feeding rate. */
export const thinDisc = (massSun: number, eddington: number, outerRg: number, seed: number): HoleDisc =>
  ({ massSun, spin: 0, eddington, outerRg, depth: 0.4, height: 0.035, stress: 0.02, cells: 18, smallest: 0, calm: 1.75, torn: 1.55, seed, state: 'thin' });
/** One of the study's three discs round a hole of this mass, fed at this rate (cloud/disc-volume-4, shots.py STATES; the rest of each stands in kinds/black-hole/core/src/model.rs). */
export const discOf = (state: DiscState, massSun: number, eddington: number, seed: number): HoleDisc => {
  const thin = thinDisc(massSun, eddington, DISCS[state].outerRg, seed);
  if (state === 'opaque') return { ...thin, depth: 1500, height: 0.03, stress: 0.008, cells: 14, calm: 0.2, torn: 1.4, state };
  if (state === 'thick') return { ...thin, depth: 300, height: 0.2, stress: 0.008, cells: 14, calm: 0.3, torn: 0.7, state };
  if (state === 'torn') return { ...thin, depth: 700, height: .2, stress: .008, cells: 6, calm: .12, torn: 1.1, state };
  if (state === 'hot') return { ...thin, depth: 1500, height: .095 * 10 ** .3, stress: .008, cells: 10, calm: .12, torn: 1.05, state };
  return thin;
};

let wasm: Promise<ArrayBuffer> | null = null;
/** Read when the first disc comes, never at the start. */
const code = () => wasm ??= fetch(new URL('./hole-disc.wasm', import.meta.url)).then(r => { if (!r.ok) throw new Error(`The disc's core did not come: ${r.status}`); return r.arrayBuffer(); }).catch((e: unknown) => { wasm = null; throw e; });
/** For a test or a worker that has the bytes already. */
export const useCore = (bytes: ArrayBuffer) => { wasm = Promise.resolve(bytes); };
export const makeTables = async (r: HoleDisc) => DiscTables.make(await code(), [r.massSun, r.eddington, r.spin, r.outerRg, r.depth, r.height, r.stress, r.cells, r.smallest, r.calm, r.torn, r.seed, Object.keys(DISCS).indexOf(r.state)]);

/** No gas beyond this, GM/c^2: the torn rim reaches past the outer radius. */
export const reachRg = (r: HoleDisc) => r.state === 'torn' ? 1.02 * TORN_STAR.reach : 1.5 * r.outerRg;
/** Kelvin that nothing in the disc passes as seen: the unit of its light in memory is made from it before anything is filled. */
export const hottest = (r: HoleDisc) => Math.exp(lnStar(r) + 0.3);
export { SHADOW_RG } from '../../universe/systems/hole';
