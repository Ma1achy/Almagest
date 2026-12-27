import type { Vec3 } from '../core/frames';

export const GROW_SHAPE_BIT = 16;
export const GROW_S = 1;

export function growFrom(floats: Float32Array, words: Uint32Array, at: number, from: Readonly<Vec3>, bornS: number) {
  for (let a = 0; a < 3; a++) floats[at + 4 + a] = from[a]! - floats[at + a]!;
  words[at + 10] = words[at + 10]! & 7 | GROW_SHAPE_BIT;
  floats[at + 11] = bornS;
}
