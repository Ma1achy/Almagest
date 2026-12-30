import { expect, it } from 'vitest';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { composeUniformWords, type LiveRays, HISTORY_PIXEL_BYTES, packLightScene, RADIANCE_PIXEL_BYTES, resolveUniformWords } from '../../../../../src/engine/render/picture/pack';
import { composeCode, resolveCode } from '../../../../../src/engine/render/picture/shader-code';
import { raySweeps, tileSpread } from '../../../../../src/engine/render/picture/work-bounds';
import { able, drawNative } from '../../../helpers/native';
import { valueOf } from '../../../names/value';

const TILE = 16, WORDS = RADIANCE_PIXEL_BYTES / 4, TRACED = 2, width = 90, height = 69;

function opened() {
  const scene = new LightScene({ width, height, focalPx: 90 }, visibleBands, valueOf(channelsOf(visibleBands)));
  scene.add({ kind: 'volume', address: 'ball', shape: { type: 'sphere', centreM: [2, -1, 40], radiusM: 9 }, emissionWm3Sr: [.2, .1, .05], extinctionPerM: [.03, .05, .08], scatteringWm3Sr: [0, 0, 0] });
  scene.add({ kind: 'far', address: 'sky', radianceWm2Sr: [.01, .02, .03] });
  const packed = valueOf(packLightScene(scene, undefined, 256 << 20, TILE)), { tileCount } = packed, code = composeCode([], 'deep');
  const walk = (sparse: Float32Array, first: number, count: number, stride: number, live: LiveRays, phase = 0) => {
    const blocks = TILE / stride;
    return drawNative(code, [composeUniformWords(packed, first, count, stride, phase, live, 0, 0, undefined, live === 'all' ? 1 : tileSpread(tileCount)), packed.views, packed.tileData, packed.primitives,
      packed.cloudBricks, new Float32Array(16), packed.surfaceHits, sparse, packed.volumeStore], [count * blocks, blocks], 1, 7);
  };
  const empty = () => {
    const floats = new Float32Array(width * height * WORDS), words = new Uint32Array(floats.buffer);
    for (let i = 0; i < width * height; i++) { floats[WORDS * i + 3] = 1e38; words[WORDS * i + 11] = 65535 * 65536; }
    return floats;
  };
  const filled = (sparse: Float32Array, stride: number) => drawNative(resolveCode(), [resolveUniformWords(width, height, stride, false), sparse, new Float32Array(20),
    new Float32Array(width * height * HISTORY_PIXEL_BYTES / 4), new Float32Array(sparse.length)], [width, height], 1);
  return { walk, empty, filled, tileCount };
}

function farthestPx(sparse: Float32Array, stride: number) {
  const words = new Uint32Array(sparse.buffer, sparse.byteOffset, sparse.length);
  let farthest = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let near = Infinity;
    for (let v = Math.max(0, y - stride); v <= Math.min(height - 1, y + stride); v++) for (let u = Math.max(0, x - stride); u <= Math.min(width - 1, x + stride); u++)
      if ((words[WORDS * (v * width + u) + 11]! & TRACED) !== 0) near = Math.min(near, Math.max(Math.abs(u - x), Math.abs(v - y)));
    farthest = Math.max(farthest, near);
  }
  return farthest;
}

it.runIf(able)('gives every pixel light from a ray no further than the step is wide, and in the end the picture of one ray a pixel', () => {
  const { walk, empty, filled, tileCount } = opened(), half = Math.floor(tileCount / 2);
  let sparse: Float32Array = empty();
  for (const [phase, { stride, rays }] of raySweeps(tileCount, TILE, 4, () => 64).entries()) {
    for (const [first, count] of [[0, half], [half, tileCount - half]] as const) {
      sparse = walk(sparse, first, count, stride, rays, phase);
      if (phase === 0 && first === 0) continue;
      const shown = filled(sparse, Math.max(4, stride));
      let dark = 0;
      for (let i = 0; i < width * height; i++) if (!(shown[WORDS * i]! > 0)) dark++;
      expect(dark, `step ${stride}, from tile ${first}`).toBe(0);
    }
    expect(farthestPx(sparse, stride), `step ${stride}`).toBeLessThan(stride);
  }
  const whole = walk(empty(), 0, tileCount, 1, 'all');
  let sum = 0, other = 0;
  for (let i = 0; i < whole.length; i += WORDS) for (let c = 0; c < 3; c++) {
    sum += whole[i + c]!;
    other += Math.abs(sparse[i + c]! - whole[i + c]!);
  }
  expect(sum).toBeGreaterThan(0);
  expect(other).toBe(0);
});
