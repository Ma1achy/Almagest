/**
 * What the ground's own shader must carry itself: small things, as stones, belong to its surface until their cell is filled and they stand there as bodies. One bit a
 * cell, for the layers that say so (`carried` in Kind.place), after the sun view in the same uniform: whoever lights ground binds that already. Read by view.wgsl `carried_there`.
 */
import { faceOf } from '../../photometric/body/land/cube';
import type { Vec3 } from '../../core/frames';
import type { Cell } from '../kind';

export const CARRIED_LAYERS = 6;
/** Cells to a side of the window about the eye, a bit each. A layer reaches some 4 cells far, 11 at a corner of the cube. */
export const WINDOW = 32;
const HEAD = 4, LAYER_WORDS = HEAD + WINDOW * WINDOW / 32;
export const CARRIED_BYTES = 4 * CARRIED_LAYERS * LAYER_WORDS;

/** `layers`: for each the level of its cells and those that are filled, all on one ground. `eye`: from the middle of that world. A cell on another face of the cube than the eye's counts as empty. */
export function carriedWords(layers: readonly { level: number; cells: readonly Cell[] }[], eye: Vec3): Uint32Array<ArrayBuffer> {
  const out = new Uint32Array(CARRIED_LAYERS * LAYER_WORDS), { face, u, v } = faceOf(eye);
  layers.slice(0, CARRIED_LAYERS).forEach(({ level, cells }, k) => {
    const n = 2 ** level, base = [u, v].map(x => Math.max(0, Math.floor((x + 1) / 2 * n) - WINDOW / 2)) as [number, number], at = k * LAYER_WORDS;
    out.set([face + 1, n, ...base], at);
    for (const c of cells) {
      const i = c.at[1] - base[0], j = c.at[2] - base[1];
      if (c.at[0] === face && i >= 0 && j >= 0 && i < WINDOW && j < WINDOW) out[at + HEAD + j]! |= 1 << i;
    }
  });
  return out;
}
