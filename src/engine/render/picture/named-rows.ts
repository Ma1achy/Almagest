import type { Vector3 } from '../../../core/math/vec';
import type { VolumeBlock } from './volume-store';

export interface NamedRows {
  readonly key: string;
  readonly revision: number;
  readonly data: Float32Array;
  readonly points: readonly { readonly word: number; readonly key: string }[];
  readonly light: readonly number[];
  readonly logLight?: readonly [first: number, count: number];
}

export function placedRows({ key, revision, data, points, light, logLight }: NamedRows, wm2PerNmgy: Readonly<Vector3>, first: (key: string) => number | undefined): VolumeBlock {
  const out = data.slice(), words = new Uint32Array(out.buffer);
  for (const row of light) for (let c = 0; c < 3; c++) out[4 * row + c]! *= wm2PerNmgy[c]!;
  if (logLight) for (let row = logLight[0]; row < logLight[0] + logLight[1]; row++) for (let c = 0; c < 3; c++) out[4 * row + c]! += Math.log(wm2PerNmgy[c]!);
  for (const { word, key: named } of points) words[word] = first(named) ?? 0;
  // source: FNV-1a (Fowler, Noll and Vo); a table that moves in the store must send its pointers again
  let content = revision;
  for (const { word } of points) content = Math.imul(content ^ words[word]!, 0x01000193) >>> 0;
  return { key, revision: content, data: out };
}

export function keptOf({ points }: NamedRows, shelf: { get(key: string): VolumeBlock | undefined }): VolumeBlock[] | undefined {
  const kept = [...new Set(points.map(({ key }) => key))].map(key => shelf.get(key));
  return kept.every(block => block !== undefined) ? kept : undefined;
}
