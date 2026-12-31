import { FRAME_POINT_WORDS, type LightScene, type PackedFramePointBatch, type SurfaceHitGrid } from '../../../../engine/render/picture/contract';
import type { Sight } from '../../../../engine/render/picture/projection';

// source: contract.ts, the words of a packed point and of a hit
const POWER = 4, UNIT = 8, FRAME = 9, PER_SR = 11, HIT = 16, LIGHT = 4;
const GREEN = 1;
// source: cloud/disc-volume-4 disc-volume/shots.py TONES and develop.py `high`, the brightest hundredth stands eight times over white
const BRIGHTEST = .99, OVER_WHITE = 8;
// source: cloud/disc-volume-4 disc-volume/develop.py `develop`, sky_ev: the stars are laid in at an exposure of their own, their mean light this many stops from middle grey; a free choice of the original, always stated
const SKY_STOPS = -7.6, MIDDLE_GREY = .18;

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

export function laidIn(batches: readonly PackedFramePointBatch[], view: LightScene['view'], white: number, shown: number, sightOf: (frame: number) => Sight): readonly PackedFramePointBatch[] {
  const mean = shown > 0 && white > 0 ? meanLight(batches, view, sightOf) : 0;
  const more = mean > 0 ? Math.max(1, MIDDLE_GREY * 2 ** SKY_STOPS * white / mean) ** shown : 1;
  if (more === 1) return batches;
  return batches.map(batch => {
    const data = batch.data.slice(0, FRAME_POINT_WORDS * batch.count);
    for (let row = 0; row < data.length; row += FRAME_POINT_WORDS) for (let c = 0; c < 3; c++) data[row + POWER + c]! *= more;
    return { ...batch, data };
  });
}
