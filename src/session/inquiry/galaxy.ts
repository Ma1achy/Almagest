import type { BareRequest, GalaxyAxes } from '../../engine/render/frame/choice';
import type { FrameReading } from '../../engine/render/level/world';
import { addressRow, keyOf } from '../../universe/rows';
import { picturePoint } from './picture-point';
import type { BareSelection } from '../selection';

export async function widestGalaxy({ out, around }: BareSelection, request: BareRequest, reading: FrameReading): Promise<GalaxyAxes | null> {
  const { width, height } = request.camera, { marked } = picturePoint(out, request, [width / 2, height / 2]), { marks } = out;
  const stars = new Map<string, number>();
  let start = 0;
  for (const { level, ends } of reading.made ?? []) {
    const end = ends[2]! * marks.stride;
    if (level === 'stars') for (let i = start; i < end; i += marks.stride) {
      const { id } = out.spaces[marks.words[i + 7]!]!.frame;
      if (id === request.address) continue;
      const hit = marked(marks.floats, marks.words, i);
      if (!hit) continue;
      const [x, y] = hit.pixel;
      if (x >= 0 && y >= 0 && x < width && y < height) stars.set(id, (stars.get(id) ?? 0) + 1);
    }
    start = end;
  }
  const [widest] = [...stars].sort((a, b) => b[1] - a[1]);
  return widest ? around.axes(widest[0]) : null;
}

export async function galaxyAt({ out, around }: BareSelection, request: BareRequest, reading: FrameReading, at: readonly [number, number]): Promise<GalaxyAxes | null> {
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
  return best ? around.axes(best.address) : null;
}
