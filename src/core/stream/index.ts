import { broken } from '../result';
/**
 * A seed for each use of a seed: `stream(seed, 'land.basins', 3)`. Never add a number to a seed for another set of draws: the next seed then has, one
 * step on, what this one has. The same bits in seed.rs (tests/unit/core/stream/index.test.ts, tools/streams/check.mjs); whole numbers only.
 *
 * With the other two held, each of seed, name and index leads one to one to the answer: two seeds never share a stream, nor do two indices or two names.
 * Between different streams of different seeds answers meet as rarely as chance has it, one in 2^32, and never in a row.
 */

import { tape } from '../tape';

function stir(x: number): number {
  let h = x | 0;
  h = Math.imul(h ^ h >>> 16, 0x21f0aaad);
  h = Math.imul(h ^ h >>> 15, 0x735a2d97);
  return (h ^ h >>> 15) >>> 0;
}
const ids = new Map<string, number>();
export function streamId(name: string): number {
  let h = ids.get(name);
  if (h !== undefined) return h;
  if (!/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/.test(name)) broken(`Not the name of a stream: ${name}`, RangeError);
  h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193);
  ids.set(name, h >>>= 0);
  return h;
}
export function seed32(seed: number): number { const hi = Math.floor(seed / 4294967296); return hi ? (seed >>> 0 ^ stir(hi)) >>> 0 : seed >>> 0; }
export const streamOf = (seed: number, id: number, index: number = 0): number => stir(stir(stir(seed32(seed)) + id | 0) + index | 0);
export const stream = (seed: number, name: string, index = 0): number => {
  const value = streamOf(seed, streamId(name), index);
  return tape ? tape.draw(name, seed + ':' + index, value) : value;
};
