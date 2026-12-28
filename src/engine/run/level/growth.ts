import type { Vec3 } from '../../../core/physics/frames/coordinates';

export const EMERGE_SHAPE_BIT = 8;
export const GROW_SHAPE_BIT = 16;
export const lightBits = (lightSun: number) => (Math.min(65535, Math.max(1, Math.round(4096 * Math.log10(Math.max(lightSun, 1))))) << 16) >>> 0;
export const GROW_S = 1;

export function growFrom(floats: Float32Array, words: Uint32Array, at: number, from: Readonly<Vec3>, bornS: number) {
  for (let a = 0; a < 3; a++) floats[at + 4 + a] = from[a]! - floats[at + a]!;
  words[at + 10] = (words[at + 10]! & ~EMERGE_SHAPE_BIT | GROW_SHAPE_BIT) >>> 0;
  floats[at + 11] = bornS;
}
