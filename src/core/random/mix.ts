export function mix(...v: number[]): number {
  let h = 0x9e3779b9;
  for (const x of v) { h ^= x | 0; h = Math.imul(h ^ h >>> 16, 0x7feb352d); h = Math.imul(h ^ h >>> 15, 0x846ca68b); h ^= h >>> 16; h = (h + 0x632be59b) | 0; }
  return h >>> 0;
}

// source: MurmurHash3 fmix32 finalizer over four seeded accumulators for a compact 128-bit digest
export function digestText(text: string): string {
  let a = 0x9e3779b9, b = 0x85ebca6b, c = 0xc2b2ae35, d = 0x27d4eb2f;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 0x85ebca6b); a ^= a >>> 13;
    b = Math.imul(b ^ (code + i), 0xc2b2ae35); b ^= b >>> 16;
    c = Math.imul(c ^ (code ^ (i << 7)), 0x27d4eb2d); c ^= c >>> 15;
    d = Math.imul(d ^ (code + Math.imul(i, 31)), 0x165667b1); d ^= d >>> 13;
  }
  const finish = (h: number) => {
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0).toString(16).padStart(8, '0');
  };
  return `${text.length.toString(16)}-${finish(a)}${finish(b)}${finish(c)}${finish(d)}`;
}
