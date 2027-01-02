import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { composeUniformWords, type LiveRays, HISTORY_PIXEL_BYTES, packLightScene, type PixelRect, RADIANCE_PIXEL_BYTES, reprojectUniformWords, resolveUniformWords } from '../../../../../src/engine/render/picture/pack';
import { composeCode, reprojectCode, resolveCode } from '../../../../../src/engine/render/picture/shader-code';
import { drawNative } from '../../../helpers/native';
import { valueOf } from '../../../names/value';
import { tileSpread, type TileArea } from '../../../../../src/engine/render/picture/work-bounds';

export const TILE = 16, WORDS = RADIANCE_PIXEL_BYTES / 4, TRACED = 2, width = 90, height = 69, focalPx = 90;
export const STAR = { x: 41, y: 22 };

type Light = [number, number, number];
export function opened({ star = false, ball = true, sky = true, radiusM = 9, dustPerM = [.03, .05, .08] as Light, atM = [2, -1, 40] as Light, glow = [.2, .1, .05] as Light, skyLight = [.01, .02, .03] as Light, white = 0 } = {}) {
  const scene = new LightScene({ width, height, focalPx }, visibleBands, valueOf(channelsOf(visibleBands)));
  if (ball) scene.add({ kind: 'volume', address: 'ball', shape: { type: 'sphere', centreM: atM, radiusM }, emissionWm3Sr: glow, extinctionPerM: dustPerM, scatteringWm3Sr: [0, 0, 0] });
  if (star) scene.add({ kind: 'point', address: 'star', centreM: [(STAR.x + .5 - width / 2) * 60 / focalPx, (STAR.y + .5 - height / 2) * 60 / focalPx, 60], radiusM: 0, irradianceWm2: [3, 2, 1] });
  if (sky) scene.add({ kind: 'far', address: 'sky', radianceWm2Sr: skyLight });
  const packed = valueOf(packLightScene(scene, undefined, 256 << 20, TILE)), { tileCount } = packed, whole = composeCode([], 'deep');
  const walk = (sparse: Float32Array, first: number, count: number, stride: number, live: LiveRays, phase = 0, round = 0, area?: TileArea, code = whole) => {
    const blocks = TILE / stride;
    return drawNative(code, [composeUniformWords(packed, first, count, stride, phase, live, round, 0, undefined, live === 'all' ? 1 : tileSpread(area ? area.wide * area.high : tileCount, area ? area.wide : Math.ceil(width / TILE)), area), packed.views, packed.tileData, packed.primitives,
      new Float32Array(16), packed.surfaceHits, sparse, packed.volumeStore, packed.skyStore], [count * blocks, blocks], 1, 6);
  };
  const resolved = (sparse: Float32Array, stride: number, out: number) => drawNative(resolveCode(), [resolveUniformWords(width, height, stride, false, 0, height, 0, packed, 0, 0, white), sparse, new Float32Array(20),
    new Float32Array(width * height * HISTORY_PIXEL_BYTES / 4), new Float32Array(sparse.length), new Uint32Array(1), packed.tileData], [width, height], 1, out);
  const filled = (sparse: Float32Array, stride: number) => resolved(sparse, stride, 4);
  return { walk, filled, kept: (sparse: Float32Array, stride: number) => resolved(sparse, stride, 3), tileCount, exact: () => filled(walk(empty(), 0, tileCount, 1, 'all'), 1) };
}

export const empty = (): Float32Array => {
  const floats = new Float32Array(width * height * WORDS), words = new Uint32Array(floats.buffer);
  for (let i = 0; i < width * height; i++) { floats[WORDS * i + 3] = 1e38; words[WORDS * i + 11] = 65535 * 65536; }
  return floats;
};
export const flags = (sparse: Float32Array) => new Uint32Array(sparse.buffer, sparse.byteOffset, sparse.length);
export const traced = (sparse: Float32Array, x: number, y: number) => (flags(sparse)[WORDS * (y * width + x) + 11]! & TRACED) !== 0;
export const history = (picture: Float32Array) => {
  const out = new Float32Array(width * height * HISTORY_PIXEL_BYTES / 4), words = new Uint32Array(out.buffer);
  for (let i = 0; i < width * height; i++) { out.set(picture.subarray(WORDS * i, WORDS * i + 7), 8 * i); words[8 * i + 7] = 4; }
  return out;
};
export const renew = (sparse: Float32Array, rects: readonly PixelRect[], before: Float32Array = history(sparse)) => {
  const code = reprojectCode(), still = [0, 0, 0] as const, none = new Float32Array(20), only = code.slice(0, code.indexOf('@compute')) + code.slice(code.lastIndexOf('@compute'));
  return drawNative(only, [reprojectUniformWords(width, height, false, false, focalPx, focalPx, 0, false, still, still, still, still, 0, height, rects), before, none, none, sparse], [width, height], 1);
};
export const green = (picture: Float32Array) => Float32Array.from({ length: width * height }, (_, i) => picture[WORDS * i + 1]!);
