import type { RowChunk } from '../work-bounds';

// source: mean.wgsl and apart.wgsl, the mean of a pixel's looks, what is shown of it without its points, a further look, and stood.wgsl, what stood there
export const MEAN_PIXEL_BYTES = 16, SHOWN_PIXEL_BYTES = 8, LOOK_PIXEL_BYTES = 16, STOOD_PIXEL_BYTES = 4;

export interface MeanStep { readonly begins: boolean; readonly takes: boolean; readonly looks: number; readonly whitePerRef: number }

export function meanUniformWords(width: number, height: number, { rowStart, rowCount }: RowChunk, { begins, takes, looks, whitePerRef }: MeanStep): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(8);
  words.set([width, height, rowStart, rowCount, Number(begins), Number(takes), looks]);
  new Float32Array(words.buffer)[7] = whitePerRef;
  return words;
}
