import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import type { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import {
  binUniformWords,
  composeUniformWords,
  createPackArenas,
  defaultViewRows,
  HISTORY_PIXEL_BYTES,
  METER_WORDS,
  packLightMatter,
  packLightScene,
  RADIANCE_PIXEL_BYTES,
  reprojectUniformWords,
  resolveUniformWords,
  type PackedLightScene,
} from '../../../../../src/engine/render/picture/pack';
import {
  binCode,
  composeCode,
  exposeCode,
  exposeUniformWords,
  reprojectCode,
  resolveCode,
} from '../../../../../src/engine/render/picture/shader-code';
import {
  computeBinLayout,
  METER_GROUP_PX,
  planBinDispatches,
  planComposeDispatches,
  planRowDispatches,
  WORKGROUP_1D,
  WORKGROUP_2D,
} from '../../../../../src/engine/render/picture/work-bounds';
import type { Exposure, LightScene, NeutralFilmRecord, VolumeShaderPart } from '../../../../../src/engine/render/picture/contract';
import { NEUTRAL_FILM } from '../../../../../src/engine/render/picture/camera';
import { VT_INTERIOR } from '../../../../../src/universe/web/lattice';
import { able, drawNative } from '../../../helpers/native';
import { valueOf } from '../../../names/value';

let cachedBin: WgslExec | undefined;
let cachedReproject: WgslExec | undefined;
let cachedCompose: WgslExec | undefined;
let cachedResolve: WgslExec | undefined;
let cachedExpose: WgslExec | undefined;

function binExec(): WgslExec {
  return cachedBin ??= new WgslExec(new WgslParser().parse(binCode()));
}

function reprojectExec(): WgslExec {
  return cachedReproject ??= new WgslExec(new WgslParser().parse(reprojectCode()));
}

function composeExec(volumeParts: readonly VolumeShaderPart[] = []): WgslExec {
  if (volumeParts.length === 0) return cachedCompose ??= new WgslExec(new WgslParser().parse(composeCode()));
  return new WgslExec(new WgslParser().parse(composeCode(volumeParts)));
}

function resolveExec(): WgslExec {
  return cachedResolve ??= new WgslExec(new WgslParser().parse(resolveCode()));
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
  const walked = new Float32Array(radianceBuf.length);
  const nonEmptyF32 = (a: Float32Array) => a.length ? a : new Float32Array(4);
  const nonEmptyU32 = (a: Uint32Array) => a.length ? a : new Uint32Array(4);
  const compose = able ? undefined : composeExec();
  const batchSize = tilesPerBatch ?? packed.tileCount;
  const groupsPerTileSide = Math.ceil(packed.tilePx / WORKGROUP_2D);

  for (let first = 0; first < packed.tileCount; first += batchSize) {
    const count = Math.min(batchSize, packed.tileCount - first);
    const uniform = composeUniformWords(packed, first, count);
    if (able) {
      walked.set(drawNative(
        composeCode(),
        [uniform, nonEmptyF32(packed.views), nonEmptyU32(packed.tileData), nonEmptyF32(packed.primitives), new Float32Array(16), nonEmptyF32(packed.surfaceHits), walked, nonEmptyF32(packed.volumeStore), nonEmptyF32(packed.skyStore)],
        [count * packed.tilePx, packed.tilePx],
        2,
        6,
      ));
    } else {
      const gxTiles = count === 1 && packed.width <= WORKGROUP_2D ? 1 : count * groupsPerTileSide;
      const gyTiles = count === 1 && packed.height <= WORKGROUP_2D ? 1 : groupsPerTileSide;
      compose!.dispatchWorkgroups('composeTile', [gxTiles, gyTiles, 1], {
        0: {
          0: { uniform },
          1: packed.views,
          2: packed.tileData,
          3: packed.primitives,
          4: new Float32Array(16),
          5: packed.surfaceHits,
          6: walked,
          7: packed.volumeStore,
          8: packed.skyStore,
        },
      });
    }
  }

  const { width, height, surfaceHits, hasSurfaceHits } = packed;
  const uniform = resolveUniformWords(width, height, 1, hasSurfaceHits, 0, height, 0, packed);
  if (able) {
    radianceBuf.set(drawNative(resolveCode(), [uniform, walked, surfaceHits, new Float32Array(pixels * HISTORY_PIXEL_BYTES / 4), radianceBuf, new Uint32Array(3), packed.tileData], [width, height], 2, 4));
  } else {
    resolveExec().dispatchWorkgroups('resolvePicture', [Math.ceil(width / WORKGROUP_2D), Math.ceil(height / WORKGROUP_2D), 1], {
      0: { 0: { uniform }, 1: walked, 2: surfaceHits, 3: new Float32Array(pixels * HISTORY_PIXEL_BYTES / 4), 4: radianceBuf, 5: new Uint32Array(3), 6: packed.tileData },
    });
  }
  const meterBuf = new Uint32Array(METER_WORDS);
  const screenBuf = new Uint32Array(1 + pixels);
  runExpose(packed.width, packed.height, mode, exposure, film, radianceBuf, meterBuf, screenBuf);
  return { packed, ...decodeOutput(pixels, radianceBuf, meterBuf, screenBuf) };
}

function runExpose(
  width: number,
  height: number,
  mode: 'light' | 'samples',
  exposure: Exposure,
  film: NeutralFilmRecord,
  radianceBuf: Float32Array,
  meterBuf: Uint32Array,
  screenBuf: Uint32Array,
): void {
  const expose = exposeExec();
  const rowChunks = planRowDispatches(width, height);
  const gx = Math.ceil(width / WORKGROUP_2D);
  const gxMeter = Math.ceil(width / METER_GROUP_PX);
  const baseUniform = exposeUniformWords(width, height, mode, exposure, film, 0, height);
  expose.dispatchWorkgroups('meterClear', [Math.ceil(METER_WORDS / WORKGROUP_1D), 1, 1], {
    0: { 0: { uniform: baseUniform }, 1: radianceBuf, 2: meterBuf, 3: screenBuf },
  });
  for (const chunk of rowChunks) {
    const u = exposeUniformWords(width, height, mode, exposure, film, chunk.rowStart, chunk.rowCount);
    expose.dispatchWorkgroups('meterBins', [gxMeter, Math.ceil(chunk.rowCount / METER_GROUP_PX), 1], {
      0: { 0: { uniform: u }, 1: radianceBuf, 2: meterBuf, 3: screenBuf },
    });
  }
  expose.dispatchWorkgroups('meterSolve', [1, 1, 1], {
    0: { 0: { uniform: baseUniform }, 1: radianceBuf, 2: meterBuf, 3: screenBuf },
  });
  for (const chunk of rowChunks) {
    const u = exposeUniformWords(width, height, mode, exposure, film, chunk.rowStart, chunk.rowCount);
    expose.dispatchWorkgroups('developScreen', [gx, Math.ceil(chunk.rowCount / WORKGROUP_2D), 1], {
      0: { 0: { uniform: u }, 1: radianceBuf, 2: meterBuf, 3: screenBuf },
    });
  }
}

function decodeOutput(
  pixels: number,
  radianceBuf: Float32Array,
  meterBuf: Uint32Array,
  screenBuf: Uint32Array,
) {
  const u32View = new Uint32Array(radianceBuf.buffer);
  const radianceWm2Sr = new Float32Array(3 * pixels);
  const depthM = new Float32Array(pixels);
  const transmission = new Float32Array(3 * pixels);
  const motionPx = new Float32Array(2 * pixels).fill(NaN);
  const samples = new Uint32Array(pixels);
  const emitterIds = new Uint32Array(pixels);
  const flags = new Uint32Array(pixels);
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
    flags[i] = u32View[o + 11]!;
  }

  const rgba = new Uint8Array(screenBuf.buffer, 4, pixels * 4);
  const refFloats = new Float32Array(meterBuf.buffer);
  return {
    radianceWm2Sr,
    depthM,
    transmission,
    motionPx,
    samples,
    emitterIds,
    flags,
    rgba: new Uint8Array(rgba),
    litPixels: meterBuf[256]!,
    totalSamples: meterBuf[257]!,
    maxSamples: meterBuf[258]!,
    referenceWm2Sr: refFloats[259]!,
  };
}

export function runGpuBinOnly(
  scene: LightScene,
  options: {
    view?: FlatView;
    tilePx?: number;
    limitBytes?: number;
    room?: number;
  } = {},
) {
  const { view, tilePx = VT_INTERIOR, limitBytes = 128 << 20, room } = options;
  const { width, height, focalPx } = scene.view;
  const arenas = createPackArenas(), { volumes } = arenas, matter = valueOf(packLightMatter(scene, limitBytes, arenas));
  const views = view && view.rows.count > 0
    ? new Float32Array(view.rows.floats.subarray(0, view.rows.count * view.rows.stride))
    : defaultViewRows(scene.view);
  const whole = valueOf(computeBinLayout(width, height, tilePx, matter.primitiveCount, matter.generalCount, limitBytes)), layout = room ? { ...whole, maxTileItems: room } : whole;
  const plan = planBinDispatches(layout);
  const projBuf = new Float32Array(layout.projFloats);
  const tileMeta = new Uint32Array(layout.metaWords);
  const tileData = new Uint32Array(layout.tileDataWords);
  const ptAccum = new Uint32Array(layout.ptAccumWords);

  const bin = binExec();
  const runChunks = (entry: string, chunks: typeof plan.clearMeta) => {
    for (const chunk of chunks) {
      const uniform = binUniformWords(layout, focalPx, chunk, matter.webSpan);
      bin.dispatchWorkgroups(entry, [chunk.groupsX, 1, 1], {
        0: {
          0: { uniform },
          1: views,
          2: matter.primIndex,
          3: matter.primitives,
          4: projBuf,
          5: tileMeta,
          6: tileData,
          7: ptAccum,
        },
      });
    }
  };

  runChunks('binClearMeta', plan.clearMeta);
  runChunks('binClearSlots', plan.clearSlots);
  runChunks('binProject', plan.project);
  runChunks('binCountWide', plan.countWide);
  runChunks('binAllocTiles', plan.allocTiles);
  runChunks('binAllocPixels', plan.allocPixels);
  runChunks('binScatterDirect', plan.scatterDirect);
  runChunks('binScatterWide', plan.scatterWide);
  runChunks('binAccumSlices', plan.accumSlices);
  runChunks('binFinalizePixels', plan.finalizePixels);

  return { matter, volumes, views, layout, plan, projBuf, tileMeta, tileData, ptAccum };
}

export function runGpuBinnedPicture(
  scene: LightScene,
  options: {
    view?: FlatView;
    exposure?: Exposure;
    mode?: 'light' | 'samples';
    tilePx?: number;
    film?: NeutralFilmRecord;
    limitBytes?: number;
    volumeParts?: readonly VolumeShaderPart[];
    stride?: 1 | 2 | 4;
    settleFrames?: number;
    previous?: { history: Float32Array; resolvedBuf: Float32Array };
    reproject?: {
      prevFocalPx: number;
      prevRightFromCurr: readonly [number, number, number];
      prevDownFromCurr: readonly [number, number, number];
      prevForwardFromCurr: readonly [number, number, number];
      deltaEyePrevCamM: readonly [number, number, number];
    };
  } = {},
) {
  const {
    view,
    exposure = { gain: 1 },
    mode = 'light',
    tilePx = VT_INTERIOR,
    film = NEUTRAL_FILM,
    limitBytes = 128 << 20,
    volumeParts = [],
    stride = 1,
    settleFrames = 1,
    previous,
    reproject,
  } = options;
  const { width, height, focalPx } = scene.view;
  const binned = runGpuBinOnly(scene, { view, tilePx, limitBytes });
  const { matter, views, layout, tileData } = binned;
  const pixels = width * height;
  const sparseBuf = new Float32Array((pixels * RADIANCE_PIXEL_BYTES) / 4);
  const resolvedBuf = new Float32Array((pixels * RADIANCE_PIXEL_BYTES) / 4);
  const rowChunks = planRowDispatches(width, height);
  const gx = Math.ceil(width / WORKGROUP_2D);

  const history = new Float32Array(pixels * HISTORY_PIXEL_BYTES / 4);
  if (stride > 1) {
    const hasHistory = !!previous;
    for (const chunk of rowChunks) {
      const rUniform = reprojectUniformWords(
        width,
        height,
        hasHistory,
        !hasHistory,
        focalPx,
        reproject?.prevFocalPx ?? focalPx,
        0,
        matter.hasSurfaceHits,
        reproject?.prevRightFromCurr ?? [1, 0, 0],
        reproject?.prevDownFromCurr ?? [0, 1, 0],
        reproject?.prevForwardFromCurr ?? [0, 0, 1],
        reproject?.deltaEyePrevCamM ?? [0, 0, 0],
        chunk.rowStart,
        chunk.rowCount,
      );
      reprojectExec().dispatchWorkgroups('reprojectPicture', [gx, Math.ceil(chunk.rowCount / WORKGROUP_2D), 1], {
        0: { 0: { uniform: rUniform }, 1: previous?.history ?? history, 2: matter.surfaceHits, 3: previous?.resolvedBuf ?? resolvedBuf, 4: sparseBuf },
      });
    }
  }

  const compose = composeExec(volumeParts);
  const volumeStore = binned.volumes.whole();
  const blocksPerSide = Math.max(1, Math.floor(tilePx / stride));
  const groupsY = Math.ceil(blocksPerSide / WORKGROUP_2D);
  const totalPhases = Math.min(settleFrames, stride * stride);
  const composeChunks = planComposeDispatches(0, layout.tileCount, tilePx, stride, matter.generalCount, matter.lampCount);
  for (let phase = 0; phase < totalPhases; phase++) {
    for (const chunk of composeChunks) {
      const cUniform = composeUniformWords(
        {
          width,
          height,
          tilePx,
          lampCount: matter.lampCount,
          hasSurfaceHits: matter.hasSurfaceHits,
          hasOpaque: matter.hasOpaque,
          focalPx,
          farRadianceWm2Sr: matter.farRadianceWm2Sr,
          pxInfoOffset: layout.pxInfoOffset,
          ptSlotsOffset: layout.ptSlotsOffset,
          customFirst: matter.customFirst,
          customCount: matter.customCount,
        },
        chunk.firstTile,
        chunk.tileBatch,
        stride,
        phase,
        stride > 1 ? 'next' : 'all',
      );
      compose.dispatchWorkgroups('composeTile', [Math.ceil((chunk.tileBatch * blocksPerSide) / WORKGROUP_2D), groupsY, 1], {
        0: {
          0: { uniform: cUniform },
          1: views,
          2: tileData,
          3: matter.primitives,
          4: new Float32Array(16),
          5: matter.surfaceHits,
          6: sparseBuf,
          7: volumeStore,
          8: binned.volumes.sky.whole(),
        },
      });
    }
  }

  const settled = totalPhases >= stride * stride;
  for (const chunk of rowChunks) {
    const resUniform = resolveUniformWords(width, height, settled ? 1 : stride, matter.hasSurfaceHits, chunk.rowStart, chunk.rowCount, 0, { ...layout, focalPx });
    resolveExec().dispatchWorkgroups('resolvePicture', [gx, Math.ceil(chunk.rowCount / WORKGROUP_2D), 1], {
      0: { 0: { uniform: resUniform }, 1: sparseBuf, 2: matter.surfaceHits, 3: history, 4: resolvedBuf, 5: new Uint32Array(3), 6: tileData },
    });
  }

  const meterBuf = new Uint32Array(METER_WORDS);
  const screenBuf = new Uint32Array(1 + pixels);
  runExpose(width, height, mode, exposure, film, resolvedBuf, meterBuf, screenBuf);
  return {
    matter,
    layout,
    tileMeta: binned.tileMeta,
    tileData,
    sparseBuf,
    history,
    resolvedBuf,
    ...decodeOutput(pixels, resolvedBuf, meterBuf, screenBuf),
  };
}
