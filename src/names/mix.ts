export function mix(...v: number[]): number {
  let h = 0x9e3779b9;
  for (const x of v) { h ^= x | 0; h = Math.imul(h ^ h >>> 16, 0x7feb352d); h = Math.imul(h ^ h >>> 15, 0x846ca68b); h ^= h >>> 16; h = (h + 0x632be59b) | 0; }
  return h >>> 0;
}
