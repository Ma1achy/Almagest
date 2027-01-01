export const TURN_WORDS = 4, BLOCK_WORDS = 3, BLOCK_PX = 8;
// source: OURS, words of a turn: ten bits of the change above twenty-two of the pixel
const PIXEL_BITS = 22;
export const shownNumbers = `const TURN_WORDS = ${TURN_WORDS}u;
const BLOCK_WORDS = ${BLOCK_WORDS}u;
const BLOCK_PX = ${BLOCK_PX}u;
const PIXEL_BITS = ${PIXEL_BITS}u;`;

export interface ShownTurn { readonly atMs: number; readonly stands: boolean; readonly cut: boolean; readonly last: boolean; readonly sample?: number }
export interface ShownRecord { readonly widthPx: number; readonly heightPx: number; readonly turns: readonly ShownTurn[]; readonly changes: Uint32Array; readonly samples: Uint32Array; readonly lost: number }
export interface Changed { readonly change: number; readonly at: readonly [number, number]; readonly jumped: number; readonly uncovered: number; readonly compared: number }

export const blocksOf = (widthPx: number, heightPx: number) => Math.ceil(widthPx / BLOCK_PX) * Math.ceil(heightPx / BLOCK_PX);
// source: OURS, two frames of sixty at first, then a share of the time gone by, so that a time is known to the same share of itself
export const spacingMs = (elapsedMs: number, samples: number) => Math.max(33, elapsedMs * 5.6 / samples);

export function changedIn({ changes, widthPx }: Pick<ShownRecord, 'changes' | 'widthPx'>, turn: number): Changed {
  const from = TURN_WORDS * turn, most = changes[from]!, jumped = changes[from + 1]!, uncovered = changes[from + 2]!, compared = changes[from + 3]!, pixel = most & (1 << PIXEL_BITS) - 1;
  return { change: (most >>> PIXEL_BITS) / 1023, at: [pixel % widthPx, Math.floor(pixel / widthPx)], jumped, uncovered, compared };
}

export interface Block { readonly light: readonly [number, number, number]; readonly solid: number; readonly depthLog2: number }
export function blockOf({ widthPx, heightPx }: Pick<ShownRecord, 'widthPx' | 'heightPx'>, sample: Uint32Array, block: number): Block {
  const across = Math.ceil(widthPx / BLOCK_PX), x = block % across, y = Math.floor(block / across);
  const pixels = Math.min(BLOCK_PX, widthPx - x * BLOCK_PX) * Math.min(BLOCK_PX, heightPx - y * BLOCK_PX);
  const a = sample[BLOCK_WORDS * block]!, b = sample[BLOCK_WORDS * block + 1]!, solids = b >>> 16, scale = 1 / 255 / pixels;
  return { light: [(a & 0xffff) * scale, (a >>> 16) * scale, (b & 0xffff) * scale], solid: solids / pixels, depthLog2: solids ? sample[BLOCK_WORDS * block + 2]! / 256 / solids - 16 : 0 };
}
export const sampleOf = ({ samples, widthPx, heightPx }: Pick<ShownRecord, 'samples' | 'widthPx' | 'heightPx'>, n: number) => {
  const words = BLOCK_WORDS * blocksOf(widthPx, heightPx);
  return samples.subarray(n * words, (n + 1) * words);
};
