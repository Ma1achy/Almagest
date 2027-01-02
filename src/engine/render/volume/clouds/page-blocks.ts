import { latticeFinish } from '../../../../core/random/lattice.twin';
import { broken } from '../../../../core/result';

// source: 1888² cloud page at hour 48, 64² blocks took 35 MiB off the pole compared with 109 uncompressed.
const SIDE = 64, CELLS = SIDE * SIDE;
export const PAGE_WORDS = 8;

interface Sheet {
  readonly size: number;
  readonly words: Uint32Array | readonly Uint32Array[];
  readonly blockSide?: number;
}

function indexed(size: number, rows: readonly Uint32Array[], out: Uint32Array): number | undefined {
  const across = Math.ceil(size / SIDE), headers = across * across * PAGE_WORDS;
  const indices = new Uint16Array(CELLS), palette = new Uint32Array(CELLS);
  // source: Knuth, The Art of Computer Programming 6.4, linear probing with load at most one half.
  const places = new Int16Array(CELLS * 2), mask = places.length - 1;
  let written = headers, header = 0;
  for (let y = 0; y < size; y += SIDE) for (let x = 0; x < size; x += SIDE) {
    const width = Math.min(size - x, SIDE), height = Math.min(size - y, SIDE);
    for (let field = 0; field < PAGE_WORDS; field++) {
      places.fill(-1);
      let count = 0, entries = 0;
      for (let j = y; j < y + height; j++) {
        const row = rows[j]!;
        let at = x * PAGE_WORDS + field;
        for (let i = 0; i < width; i++, at += PAGE_WORDS) {
          const word = row[at]!;
          let slot = latticeFinish(word) & mask;
          while (places[slot] !== -1 && palette[places[slot]!] !== word) slot = (slot + 1) & mask;
          let index = places[slot]!;
          if (index === -1) {
            index = entries++;
            places[slot] = index;
            palette[index] = word;
          }
          indices[count++] = index;
        }
      }
      const bits = Math.ceil(Math.log2(entries)), perWord = bits ? Math.floor(32 / bits) : 0;
      const first = written + (bits ? Math.ceil(count / perWord) : 0);
      written = first + entries;
      if (written >= out.length || first >= 2 ** 28) return;
      out[header++] = first * 16 + bits;
      out.set(palette.subarray(0, entries), first);
      if (!bits) continue;
      for (let i = 0, at = first; i < count;) {
        let packed = 0;
        const end = Math.min(i + perWord, count);
        for (let shift = 0; i < end; shift += bits) packed |= indices[i++]! << shift;
        out[--at] = packed;
      }
    }
  }
  return written;
}

export function pageBlocks(sheets: readonly Sheet[]) {
  const [sheet] = sheets;
  if (sheets.length === 1 && sheet?.blockSide !== undefined && sheet.words instanceof Uint32Array) {
    return { words: sheet.words, side: sheet.blockSide };
  }
  if (sheets.some(({ blockSide }) => blockSide !== undefined)) broken('Pack row bands for a single cloud page');
  const bands = sheets.flatMap(({ words }) => words instanceof Uint32Array ? [words] : words);
  const total = bands.reduce((sum, words) => sum + words.length, 0);
  const out = new Uint32Array(Math.max(4, Math.ceil(total / 4) * 4));
  if (sheets.length === 1 && sheet && sheet.size >= SIDE && sheet.size ** 2 * PAGE_WORDS === total) {
    const stride = sheet.size * PAGE_WORDS;
    const rows = bands.flatMap(band => Array.from({ length: band.length / stride }, (_, row) => band.subarray(row * stride, (row + 1) * stride)));
    const used = indexed(sheet.size, rows, out);
    if (used !== undefined) return { words: out.slice(0, Math.ceil(used / 4) * 4), side: SIDE };
  }
  let at = 0;
  for (const words of bands) {
    out.set(words, at);
    at += words.length;
  }
  return { words: out, side: 0 };
}
