import type { sensorSplats } from './splats';
import { Table } from '../../../../core/memory/table';
import type { LightBand } from '../capture/input';
import type { InstrumentRecord } from '../capture/records';
import type { GpuBrightSource } from '../picture-layout';
import { buildLensFlareAtlas, type LensFlareAtlas } from './ghost-trace';
import { lensIris } from './opening';
import { irisRim } from './iris';
import { prescriptionFromLensDesign, type LensPrescription } from './prescription';
import { buildCameraStarburstKernel } from './starburst';

export const FFT_PARAMS_BYTES = 64;
export const GLARE_ATLAS_PARAMS_BYTES = 112;

export function nextPowerOfTwo(value: number): number {
  let n = 1;
  while (n < value) n <<= 1;
  return n;
}

export function stockhamStages(size: number): readonly { readonly half: number; readonly radix: 2 | 4 }[] {
  const stages: { half: number; radix: 2 | 4 }[] = [];
  let half = 1;
  while (half * 4 <= size) {
    stages.push({ half, radix: 4 });
    half *= 4;
  }
  while (half * 2 <= size) {
    stages.push({ half, radix: 2 });
    half *= 2;
  }
  return stages;
}

export function packFftParams(opts: {
  readonly imgWidth: number;
  readonly imgHeight: number;
  readonly imgStride: number;
  readonly flags: number;
  readonly fftWidth: number;
  readonly fftHeight: number;
  readonly stageHalf: number;
  readonly stageRadix: 2 | 4;
  readonly sign: -1 | 1;
  readonly vertical: boolean;
  readonly padFadePx: number;
  readonly sourceCount: number;
  readonly farWidth?: number;
  readonly farHeight?: number;
  readonly farStepPx?: number;
  readonly farGain?: number;
}): ArrayBuffer {
  const buf = new ArrayBuffer(FFT_PARAMS_BYTES);
  const u32 = new Uint32Array(buf, 0, 8);
  const f32 = new Float32Array(buf, 32, 8);
  u32.set([
    opts.imgWidth,
    opts.imgHeight,
    opts.imgStride,
    opts.flags,
    opts.fftWidth,
    opts.fftHeight,
    opts.stageHalf,
    opts.stageRadix,
  ]);
  f32.set([
    opts.sign,
    opts.vertical ? 1 : 0,
    opts.padFadePx,
    opts.sourceCount,
    opts.farWidth ?? 1,
    opts.farHeight ?? 1,
    opts.farStepPx ?? 1,
    opts.farGain ?? 1,
  ]);
  return buf;
}

export function spreadOnGrid(psfRgb: Float32Array, psfSize: number, fftWidth: number, fftHeight: number): Float32Array<ArrayBuffer> {
  const grid = new Float32Array(fftWidth * fftHeight * 4);
  const half = (psfSize - 1) >> 1;
  for (let y = 0; y < psfSize; y++) {
    const row = ((y - half + fftHeight) % fftHeight) * fftWidth;
    for (let x = 0; x < psfSize; x++) {
      const from = (y * psfSize + x) * 3;
      grid.set([psfRgb[from]!, psfRgb[from + 1]!, psfRgb[from + 2]!], (row + ((x - half + fftWidth) % fftWidth)) * 4);
    }
  }
  return grid;
}

export interface PackedGlareAtlasBuffers {
  readonly paramsBuffer: ArrayBuffer;
  readonly metaBuffer: Float32Array;
  readonly patchesBuffer: Float32Array;
  readonly sourcesBuffer: Float32Array;
  readonly active: boolean;
}

function packIrisUvFloat(u: number, v: number): number {
  const uInt = Math.max(0, Math.min(65535, Math.round(u * 16384 + 32768)));
  const vInt = Math.max(0, Math.min(65535, Math.round(v * 16384 + 32768)));
  const bits = (uInt | (vInt << 16)) >>> 0;
  const view = new DataView(new ArrayBuffer(4));
  view.setUint32(0, bits, true);
  return view.getFloat32(0, true);
}

const RIM_TURNS = 256;

const packedAtlasBufferCache = new Map<string, { readonly meta: Float32Array; readonly patches: Float32Array }>();

function encodeAtlasBuffers(atlas: LensFlareAtlas, prescription: LensPrescription): { readonly meta: Float32Array; readonly patches: Float32Array } {
  const key = JSON.stringify([atlas.prescriptionId, atlas.fNumber, atlas.pairs.length, atlas.patchSize, prescription.iris]);
  const cached = packedAtlasBufferCache.get(key);
  if (cached) return cached;

  const pairCount = atlas.pairs.length;
  const fieldCount = atlas.fieldCount;
  const pSize = atlas.patchSize;
  const totalSlices = Math.max(1, pairCount * fieldCount);
  const meta = new Float32Array(totalSlices * 4 + RIM_TURNS);
  meta.set(irisRim(lensIris(prescription, atlas.fNumber).iris, RIM_TURNS), totalSlices * 4);
  const patches = new Float32Array(totalSlices * pSize * pSize * 4);

  for (let g = 0; g < pairCount; g++) {
    const pair = atlas.pairs[g]!;
    for (let k = 0; k < fieldCount; k++) {
      const slice = pair.slices[k]!;
      const sIdx = g * fieldCount + k;
      meta[sIdx * 4] = slice.xMinMm;
      meta[sIdx * 4 + 1] = slice.xMaxMm;
      meta[sIdx * 4 + 2] = slice.yHalfMm;
      meta[sIdx * 4 + 3] = slice.active ? 1 : 0;
      if (!slice.active) continue;
      const base = sIdx * pSize * pSize * 4;
      for (let p = 0; p < pSize * pSize; p++) {
        patches[base + p * 4] = slice.patchRgba[p * 4]!;
        patches[base + p * 4 + 1] = slice.patchRgba[p * 4 + 1]!;
        patches[base + p * 4 + 2] = slice.patchRgba[p * 4 + 2]!;
        patches[base + p * 4 + 3] = packIrisUvFloat(slice.patchIrisUv[p * 2]!, slice.patchIrisUv[p * 2 + 1]!);
      }
    }
  }

  const out = { meta, patches };
  if (packedAtlasBufferCache.size > 16) packedAtlasBufferCache.clear();
  packedAtlasBufferCache.set(key, out);
  return out;
}

export const pointLayout = new Table('POINT', {
  position: ['xPx', 'yPx', 'depthM'],
  flux: ['red', 'green', 'blue'],
} as const);

export function packBrightSourcesBuffer(
  sources: readonly GpuBrightSource[], debits: ReturnType<typeof sensorSplats>['debits'] = [],
) {
  const out = new Float32Array(Math.max(1, sources.length + debits.length) * pointLayout.rows * 4);
  for (const [i, { xPx, yPx, depthM, fluxRgb }] of sources.entries()) {
    const [red, green, blue] = fluxRgb;
    pointLayout.write({
      position: { xPx, yPx, depthM: Number.isFinite(depthM) ? depthM : 1e30 },
      flux: { red, green, blue },
    }, out, i * pointLayout.rows);
  }
  for (const [i, taps] of debits.entries()) {
    const offset = (sources.length + i) * pointLayout.rows * 4 + pointLayout.float('flux');
    for (const { source, share } of taps) {
      for (let c = 0; c < 3; c++) out[offset + c]! += sources[source]!.fluxRgb[c]! * share;
    }
  }
  return out;
}

export function packRayTracedGlareBuffers(
  prescription: LensPrescription,
  opts: {
    readonly width: number;
    readonly height: number;
    readonly stride: number;
    readonly fNumber: number;
    readonly pixelScaleArcsec?: number;
    readonly meanRgb: readonly [number, number, number];
    readonly sources: readonly GpuBrightSource[];
    readonly bands: readonly LightBand[];
    readonly enabled: boolean;
    readonly maxPairs?: number;
  },
): PackedGlareAtlasBuffers {
  const buf = new ArrayBuffer(GLARE_ATLAS_PARAMS_BYTES);
  const u32 = new Uint32Array(buf, 0, 4);
  const f32 = new Float32Array(buf, 16, 24);

  const hasSurfaces = opts.enabled && prescription.surfaces.length >= 2;
  const atlas = hasSurfaces
    ? buildLensFlareAtlas(prescription, opts.fNumber, opts.bands, opts.maxPairs ?? 18, 26, 52)
    : null;
  const encoded = atlas ? encodeAtlasBuffers(atlas, prescription) : { meta: new Float32Array(4), patches: new Float32Array(4) };

  const veilR = atlas ? opts.meanRgb[0] * atlas.veilCoeffRgb[0] : 0;
  const veilG = atlas ? opts.meanRgb[1] * atlas.veilCoeffRgb[1] : 0;
  const veilB = atlas ? opts.meanRgb[2] * atlas.veilCoeffRgb[2] : 0;
  const pairCount = atlas?.pairs.length ?? 0;
  const doGhosts = pairCount > 0 && opts.sources.length > 0;
  const flags = doGhosts ? 2 : 0;
  const focalMm = atlas?.focalLengthMm ?? prescription.nominalFocalLengthMm;
  const halfDiagMm = atlas?.sensorHalfDiagMm ?? 21.63;
  const halfDiagPx = Math.max(1, 0.5 * Math.hypot(opts.width, opts.height));
  const pitchMm = opts.pixelScaleArcsec
    ? (focalMm * opts.pixelScaleArcsec) / 206264.806247
    : halfDiagMm / halfDiagPx;
  const pxAreaMm2 = pitchMm * pitchMm;

  u32.set([opts.width, opts.height, opts.stride, flags]);
  f32.set([
    halfDiagMm,
    focalMm,
    atlas?.fNumber ?? opts.fNumber,
    pxAreaMm2,
    atlas?.wideOpenFNumber ?? prescription.fNumberRange[0],
    prescription.iris.bladeCount >= 3 ? RIM_TURNS : 0,
    Math.max(1, pairCount * (atlas?.fieldCount ?? 1)),
    0,
    atlas?.patchSize ?? 1,
    atlas?.fieldCount ?? 1,
    atlas?.maxFieldRatio ?? 1,
    0,
    veilR,
    veilG,
    veilB,
    0,
    atlas?.sourceHaloCoeffRgb[0] ?? 0,
    atlas?.sourceHaloCoeffRgb[1] ?? 0,
    atlas?.sourceHaloCoeffRgb[2] ?? 0,
    Math.max(1, (atlas?.sensorHalfDiagMm ?? 21.63) * 0.14),
    pairCount,
    opts.sources.length,
    0,
    0,
  ]);

  const sourcesBuffer = packBrightSourcesBuffer(opts.sources);

  const hasVeil = veilR > 0 || veilG > 0 || veilB > 0;
  return {
    paramsBuffer: buf,
    metaBuffer: encoded.meta,
    patchesBuffer: encoded.patches,
    sourcesBuffer,
    active: doGhosts || hasVeil,
  };
}

export function buildDiffractionPlanForInstrument(
  instrument: InstrumentRecord,
  opts: {
    readonly fNumber: number;
    readonly pixelScaleArcsec: number;
    readonly bands: readonly LightBand[];
    readonly prescriptionOverride?: LensPrescription;
    readonly enabled: boolean;
  },
): {
  readonly active: boolean;
  readonly nearPsfRgb: Float32Array;
  readonly nearSize: number;
  readonly cacheKey: string;
} {
  if (!opts.enabled) {
    return { active: false, nearPsfRgb: new Float32Array(3), nearSize: 1, cacheKey: 'off' };
  }

  const prescription = opts.prescriptionOverride ?? prescriptionFromLensDesign(instrument.lens);
  const wideOpen = prescription.fNumberRange[0];
  const hasBlades = prescription.iris.bladeCount >= 3 && opts.fNumber > wideOpen * 1.05;
  const hasDust = prescription.iris.dustCount > 0 || prescription.iris.scratchCount > 0;
  if (!hasBlades && !hasDust) {
    return { active: false, nearPsfRgb: new Float32Array(3), nearSize: 1, cacheKey: 'none' };
  }

  const kernel = buildCameraStarburstKernel(prescription, {
    fNumber: opts.fNumber,
    pixelScaleArcsec: opts.pixelScaleArcsec,
    bands: opts.bands,
    gridSize: 256,
    outputSize: 257,
  });
  const cacheKey = `sb|${prescription.id}|${opts.fNumber.toFixed(2)}|${opts.pixelScaleArcsec.toFixed(2)}|${prescription.iris.bladeCount}|${prescription.iris.bladeRadiusRatio}|${prescription.iris.bladeErrorFrac}`;
  return {
    active: true,
    nearPsfRgb: kernel.psf.rgb,
    nearSize: kernel.psf.size,
    cacheKey,
  };
}
