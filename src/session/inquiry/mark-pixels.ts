import type { BareRequest, Inquiry } from '../../engine/render/frame/choice';
import type { FrameReading } from '../../engine/render/level/world';
import { addressRow, keyOf } from '../../universe/rows';
import type { BareSelection } from '../selection';
import { pictureAddress } from './picture-address';
import { picturePoint, pixelOf } from './picture-point';

export type MarkInquiry = Extract<Inquiry, { of: 'what' }> & { readonly marks: readonly string[] };
export interface MarkPixel { readonly address: string; readonly pixel: readonly [number, number] }

export function markPixels(selection: BareSelection, request: BareRequest, reading: FrameReading, asked: readonly string[]): MarkPixel[] {
  const { out, scenes } = selection, { width, height } = request.camera;
  const { project } = picturePoint(out, request, [width / 2, height / 2]);
  const want = new Set(asked), pixels = new Map<string, MarkPixel>();
  const add = (address: string, point: ReturnType<typeof project>) => {
    if (!point || point.x < 0 || point.y < 0 || point.x >= width || point.y >= height) return;
    const pixel = pixelOf(point);
    pixels.set(address, { address, pixel });
  };
  const groups = [out.marks, out.lines, out.patches], order = [2, 1, 0];
  const starts = groups.map(() => 0);
  for (const { address, ends } of reading.made ?? []) {
    const place = pictureAddress(address, scenes);
    for (const [group, rows] of groups.entries()) {
      const end = ends[order[group]!]!, start = starts[group]!;
      if (place && want.has(place) && !pixels.has(place)) {
        for (let row = start; row < end && !pixels.has(place); row++) {
          add(place, project(rows.floats, rows.words, row * rows.stride, false));
        }
      }
      starts[group] = end;
    }
  }
  const rows = out.marks;
  for (const { words, galaxy } of out.beside ?? []) {
    if (!galaxy) continue;
    const floats = new Float32Array(words.buffer, words.byteOffset, words.length);
    for (let index = 0; index * rows.stride < words.length; index++) {
      const found = galaxy(index);
      if (!found) continue;
      const address = keyOf(addressRow({ address: found }, 0));
      if (want.has(address) && !pixels.has(address)) add(address, project(floats, words, index * rows.stride, false));
    }
  }
  return [...pixels.values()];
}
