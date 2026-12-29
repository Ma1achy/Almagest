import { log2, two } from './det';

export function evenly(n: number): number[] {
  const bits = Math.ceil(log2(n)), back = (x: number) => { let y = 0; for (let b = 0; b < bits; b++) y |= (x >> b & 1) << bits - 1 - b; return y; };
  return Array.from({ length: two(bits) }, (_, i) => back(i)).filter(x => x < n);
}
