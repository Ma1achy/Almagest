import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import type { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { composeUniformWords, METER_WORDS, packLightScene, RADIANCE_PIXEL_BYTES, type PackedLightScene } from '../../../../../src/engine/render/picture/pack';
import { composeCode, exposeCode, exposeUniformWords } from '../../../../../src/engine/render/picture/shader-code';
import type { Exposure, LightScene, NeutralFilmRecord } from '../../../../../src/engine/render/picture/contract';
import { NEUTRAL_FILM } from '../../../../../src/engine/render/picture/camera';
import { valueOf } from '../../../names/value';

let cachedCompose: WgslExec | undefined;
let cachedExpose: WgslExec | undefined;

function composeExec(): WgslExec {
  return cachedCompose ??= new WgslExec(new WgslParser().parse(composeCode()));
}

function exposeExec(): WgslExec {
  return cachedExpose ??= new WgslExec(new WgslParser().parse(exposeCode()));
}

export interface GpuExecutedPicture {
  readonly packed: PackedLightScene;
  readonly radianceWm2Sr: Float32Array;
  readonly depthM: Float32Array;
  readonly transmission: Float32Array;
  readonly motionPx: Float32Array;
  readonly samples: Uint32Array;
  readonly emitterIds: Uint32Array;
  readonly rgba: Uint8Array;
  readonly litPixels: number;
  readonly totalSamples: number;
  readonly maxSamples: number;
  readonly referenceWm2Sr: number;
}

export function runGpuPicture(
  scene: LightScene,
  options: {
    view?: FlatView;
    exposure?: Exposure;
    mode?: 'light' | 'samples';
    tilesPerBatch?: number;
    tilePx?: number;
    film?: NeutralFilmRecord;
    limitBytes?: number;
  } = {},
): GpuExecutedPicture {
  const { view, exposure = { gain: 1 }, mode = 'light', tilesPerBatch, tilePx, film = NEUTRAL_FILM, limitBytes = 128 << 20 } = options;
  const packed = valueOf(packLightScene(scene, view, limitBytes, tilePx));
  const pixels = packed.width * packed.height;
  const radianceBuf = new Float32Array((pixels * RADIANCE_PIXEL_BYTES) / 4);
  const compose = composeExec();
  const batchSize = tilesPerBatch ?? packed.tileCount;
  const groupsPerTileSide = Math.ceil(packed.tilePx / 8);

  for (let first = 0; first < packed.tileCount; first += batchSize) {
    const count = Math.min(batchSize, packed.tileCount - first);
    const uniform = composeUniformWords(packed, first, count);
    const gxTiles = count === 1 && packed.width <= 8 ? 1 : count * groupsPerTileSide;
    const gyTiles = count === 1 && packed.height <= 8 ? 1 : groupsPerTileSide;
    compose.dispatchWorkgroups('composeTile', [gxTiles, gyTiles, 1], {
      0: {
        0: { uniform },
        1: packed.views,
        2: packed.tileData,
        3: packed.primitives,
        4: packed.cloudLayers,
        5: packed.cloudDensity,
        6: packed.surfaceHits,
        7: radianceBuf,
        8: packed.nebulaWords,
      },
    });
  }

  const meterBuf = new Uint32Array(METER_WORDS);
  const screenBuf = new Uint32Array(1 + pixels);
  const exposeUniform = exposeUniformWords(packed.width, packed.height, mode, exposure, film);
  const expose = exposeExec();
  const bindings = {
    0: {
      0: { uniform: exposeUniform },
      1: radianceBuf,
      2: meterBuf,
      3: screenBuf,
    },
  };
  const gx = Math.ceil(packed.width / 8);
  const gy = Math.ceil(packed.height / 8);
  expose.dispatchWorkgroups('meterClear', [Math.ceil(METER_WORDS / 64), 1, 1], bindings);
  expose.dispatchWorkgroups('meterBins', [gx, gy, 1], bindings);
  expose.dispatchWorkgroups('meterSolve', [1, 1, 1], bindings);
  expose.dispatchWorkgroups('developScreen', [gx, gy, 1], bindings);

  const u32View = new Uint32Array(radianceBuf.buffer);
  const radianceWm2Sr = new Float32Array(3 * pixels);
  const depthM = new Float32Array(pixels);
  const transmission = new Float32Array(3 * pixels);
  const motionPx = new Float32Array(2 * pixels).fill(NaN);
  const samples = new Uint32Array(pixels);
  const emitterIds = new Uint32Array(pixels);
  for (let i = 0; i < pixels; i++) {
    const o = 12 * i;
    radianceWm2Sr[3 * i] = radianceBuf[o]!;
    radianceWm2Sr[3 * i + 1] = radianceBuf[o + 1]!;
    radianceWm2Sr[3 * i + 2] = radianceBuf[o + 2]!;
    depthM[i] = radianceBuf[o + 3]! >= 1e37 ? Infinity : radianceBuf[o + 3]!;
    transmission[3 * i] = radianceBuf[o + 4]!;
    transmission[3 * i + 1] = radianceBuf[o + 5]!;
    transmission[3 * i + 2] = radianceBuf[o + 6]!;
    samples[i] = u32View[o + 7]!;
    if (u32View[o + 11]! & 1) {
      motionPx[2 * i] = radianceBuf[o + 8]!;
      motionPx[2 * i + 1] = radianceBuf[o + 9]!;
    }
    emitterIds[i] = u32View[o + 10]!;
  }

  const rgba = new Uint8Array(screenBuf.buffer, 4, pixels * 4);
  const refFloats = new Float32Array(meterBuf.buffer);
  return {
    packed,
    radianceWm2Sr,
    depthM,
    transmission,
    motionPx,
    samples,
    emitterIds,
    rgba: new Uint8Array(rgba),
    litPixels: meterBuf[256]!,
    totalSamples: meterBuf[257]!,
    maxSamples: meterBuf[258]!,
    referenceWm2Sr: refFloats[259]!,
  };
}
