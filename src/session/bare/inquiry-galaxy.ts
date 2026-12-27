import type { BareRequest, GalaxyAxes } from '../../engine/bare-choice';
import type { FrameReading } from '../../engine/world-level';
import { addressRow, keyOf } from '../../universe/rows';
import { picturePoint } from './picture-point';
import type { BareSelection } from './selection';

export function galaxyAt({ out, around }: BareSelection, request: BareRequest, reading: FrameReading, at: readonly [number, number]): GalaxyAxes | null {
  const { marked } = picturePoint(out, request, at), { marks } = out;
  let best: { address: string; offPx: number; depthM: number } | undefined;
  // source: the furthest a point can round to an integer pixel is half a pixel diagonal
  const nearer = (hit: { offPx: number; depthM: number }) =>
    hit.offPx <= Math.SQRT1_2 && (!best || hit.offPx < best.offPx || hit.offPx === best.offPx && hit.depthM < best.depthM);
  let start = 0;
  for (const { level, ends } of reading.made ?? []) {
    const end = ends[2]! * marks.stride;
    if (level === 'stars') for (let i = start; i < end; i += marks.stride) {
      const frame = out.spaces[marks.words[i + 7]!]!.frame;
      if (frame.id === request.address) continue;
      const hit = marked(marks.floats, marks.words, i);
      if (hit && nearer(hit)) best = { ...hit, address: frame.id };
    }
    start = end;
  }
  for (const { words, galaxy } of out.beside ?? []) {
    if (!galaxy) continue;
    const floats = new Float32Array(words.buffer, words.byteOffset, words.length);
    for (let i = 0; i < words.length; i += marks.stride) {
      const hit = marked(floats, words, i);
      if (!hit || !nearer(hit)) continue;
      const row = galaxy(i / marks.stride);
      if (!row) continue;
      const address = keyOf(addressRow({ address: row }, 0));
      if (address !== request.address) best = { ...hit, address };
    }
  }
  return best && around?.axes ? around.axes(best.address) : null;
}
