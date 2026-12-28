import { faceOf } from '../../../core/math/geometry/cube';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Cell } from '../things/kind';

export const CARRIED_LAYERS = 6;
export const WINDOW = 32;
const HEAD = 4, LAYER_WORDS = HEAD + WINDOW * WINDOW / 32;
export const CARRIED_BYTES = 4 * CARRIED_LAYERS * LAYER_WORDS;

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
