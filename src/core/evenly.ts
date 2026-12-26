/** The order in which the first few of `n` things in a row lie evenly among all: numbers with their bits read backwards. */
export function evenly(n: number): number[] {
  const bits = Math.ceil(Math.log2(n)), back = (x: number) => { let y = 0; for (let b = 0; b < bits; b++) y |= (x >> b & 1) << bits - 1 - b; return y; };
  return Array.from({ length: 2 ** bits }, (_, i) => back(i)).filter(x => x < n);
}
