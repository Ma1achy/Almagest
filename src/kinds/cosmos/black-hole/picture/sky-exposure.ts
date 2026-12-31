import type { Vector3 } from '../../../../core/math/vec';
import { FRAME_POINT_WORDS, type LightScene, type PackedFramePointBatch, type SurfaceHitGrid } from '../../../../engine/render/picture/contract';
import type { Sight } from '../../../../engine/render/picture/projection';

// source: contract.ts, the words of a packed point and of a hit
const RADIUS = 3, POWER = 4, UNIT = 8, FRAME = 9, PER_SR = 11, HIT = 16, LIGHT = 4, THROUGH = 15;
const GREEN = 1;
// source: cloud/disc-volume-4 disc-volume/shots.py TONES and develop.py `high`, the brightest hundredth stands eight times over white
const BRIGHTEST = .99, OVER_WHITE = 8;
// source: cloud/disc-volume-4 disc-volume/develop.py `develop`, sky_ev: the stars are laid in at an exposure of their own, their mean light this many stops from middle grey; a free choice of the original, always stated
const SKY_STOPS = -7.6, MIDDLE_GREY = .18;
// source: OURS, a star of 1e31 W so lifted at its own distance is more than a single float holds: it is laid this many times as far as the hole, its way, its breadth and its light at the eye as they were
const BEYOND = 16;

export function whiteOf({ data }: SurfaceHitGrid): number {
  const lit: number[] = [];
  for (let at = LIGHT + GREEN; at < data.length; at += HIT) if (data[at]! > 0) lit.push(data[at]!);
  lit.sort((a, b) => a - b);
  return lit.length ? lit[Math.floor(BRIGHTEST * (lit.length - 1))]! / OVER_WHITE : 0;
}

export function meanLight(batches: readonly PackedFramePointBatch[], { width, height, focalPx }: LightScene['view'], sightOf: (frame: number) => Sight): number {
  let sum = 0;
  const seen = new Map<number, Sight>();
  for (const { data, count } of batches) {
    const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
    for (let i = 0; i < count; i++) {
      const row = FRAME_POINT_WORDS * i, frame = words[row + FRAME]!, sight = seen.get(frame) ?? sightOf(frame);
      seen.set(frame, sight);
      const { eye } = sight, [x, y, z] = sight.camera([data[row]! - eye[0]!, data[row + 1]! - eye[1]!, data[row + 2]! - eye[2]!]);
      if (z <= 0 || Math.abs(x) * focalPx > z * width / 2 || Math.abs(y) * focalPx > z * height / 2) continue;
      sum += data[row + POWER + GREEN]! * data[row + PER_SR]! / ((x * x + y * y + z * z) * data[row + UNIT]! ** 2);
    }
  }
  return sum * focalPx ** 2 / (width * height);
}

// source: hits.wgsl, the share of the light behind it that the gas of a pixel lets through, for the stars that stand before that gas in the picture
export function throughGas(batches: readonly PackedFramePointBatch[], { width, height, data: hits }: SurfaceHitGrid, focalPx: number, distanceM: number, sightOf: (frame: number) => Sight): readonly PackedFramePointBatch[] {
  const seen = new Map<number, Sight>();
  return batches.map(batch => {
    const data = batch.data.slice(0, FRAME_POINT_WORDS * batch.count), words = new Uint32Array(data.buffer);
    for (let row = 0; row < data.length; row += FRAME_POINT_WORDS) {
      const frame = words[row + FRAME]!, sight = seen.get(frame) ?? sightOf(frame), { eye } = sight;
      seen.set(frame, sight);
      const [x, y, z] = sight.camera([data[row]! - eye[0]!, data[row + 1]! - eye[1]!, data[row + 2]! - eye[2]!]);
      const column = Math.floor(width / 2 + focalPx * x / z), line = Math.floor(height / 2 + focalPx * y / z);
      if (z <= 0 || column < 0 || line < 0 || column >= width || line >= height || Math.hypot(x, y, z) * data[row + UNIT]! <= distanceM) continue;
      const hit = HIT * (line * width + column);
      if (hits[hit]! > 0) for (let c = 0; c < 3; c++) data[row + POWER + c]! *= hits[hit + THROUGH]!;
    }
    return { ...batch, data };
  });
}

export function laidIn(batches: readonly PackedFramePointBatch[], view: LightScene['view'], white: number, shown: number, distanceM: number, sightOf: (frame: number) => Sight): readonly PackedFramePointBatch[] {
  if (!(shown > 0 && white > 0)) return batches;
  const mean = meanLight(batches, view, sightOf), more = mean > 0 ? Math.max(1, MIDDLE_GREY * 2 ** SKY_STOPS * white / mean) ** shown : 1;
  const eyes = new Map<number, Vector3>(), eyeOf = (frame: number) => eyes.get(frame) ?? eyes.set(frame, [...sightOf(frame).eye]).get(frame)!;
  return batches.map(batch => {
    const data = batch.data.slice(0, FRAME_POINT_WORDS * batch.count), words = new Uint32Array(data.buffer);
    for (let row = 0; row < data.length; row += FRAME_POINT_WORDS) {
      const eye = eyeOf(words[row + FRAME]!), away = data[row + UNIT]! * Math.hypot(data[row]! - eye[0]!, data[row + 1]! - eye[1]!, data[row + 2]! - eye[2]!);
      const nearer = Math.min(1, BEYOND * distanceM / away);
      data[row + UNIT]! *= nearer;
      data[row + RADIUS]! *= nearer;
      for (let c = 0; c < 3; c++) data[row + POWER + c]! *= more * nearer * nearer;
    }
    return { ...batch, data };
  });
}
