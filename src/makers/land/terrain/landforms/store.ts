import { BoundedMap } from '../../../../core/memory/cache';

export interface Solved { readonly name: string; readonly field: Float32Array }
const kept = new BoundedMap<string, Float32Array>(16);
let read: Map<string, Float32Array> | undefined;

export function give(name: string, a: Float32Array): void { kept.set(name, a); }
export function keep(name: string, make: () => Float32Array): Float32Array {
  let a = kept.get(name);
  if (!a) kept.set(name, a = make());
  read?.set(name, a);
  return a;
}
/** What was made, and each kept field that it was made of. */
export function madeOf<T>(make: () => T): { made: T; fields: Solved[] } {
  const outer = read, own = read = new Map<string, Float32Array>();
  try {
    return { made: make(), fields: Array.from(own, ([name, field]) => ({ name, field })) };
  } finally { read = outer; }
}
// source: OURS, a law that only reads places solves the same land on a grid four times as wide, a sixteenth of the cells and, where a step is as long as its cell allows, a quarter of the steps
export const COARSER = 4;
