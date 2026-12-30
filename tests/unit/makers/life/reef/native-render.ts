// source: trace.wgsl, layout.ts, film.ts; native WGSL runner via drawNative
import { drawNative } from '../../../helpers/native';
import type { Vector3 } from '../../../../../src/makers/life/flora/growth/kit';
import { developUnderwaterFilm } from './film';
import { packReefGpuBuffers } from './layout';
import { REEF_TRACE_WGSL } from './shader';
import type { CpuReefImage, ReefPicturePacket } from '../../../../../src/makers/life/reef/picture';
import type { ReefRenderHints } from '../../../../../src/makers/life/reef/proof';

export interface NativeReefRenderOptions {
  readonly widthPx: number;
  readonly heightPx: number;
  readonly spp?: number;
  readonly maxBounces?: number;
  readonly threads?: number;
  readonly seed?: number;
  readonly volSteps?: number;
}

export function renderReefPacketNative(
  packet: ReefPicturePacket,
  camera: { readonly eye: Vector3; readonly look: Vector3; readonly fovDeg: number },
  hints: ReefRenderHints,
  options: NativeReefRenderOptions,
): CpuReefImage {
  const tStart = performance.now();
  const width = Math.max(16, Math.round(options.widthPx));
  const height = Math.max(16, Math.round(options.heightPx));
  const threads = Math.min(3, Math.max(1, options.threads ?? 3));

  const packed = packReefGpuBuffers(packet, camera, hints, {
    widthPx: width,
    heightPx: height,
    ...options.spp !== undefined && { spp: options.spp },
    ...options.maxBounces !== undefined && { maxBounces: options.maxBounces },
    ...options.seed !== undefined && { seed: options.seed },
    ...options.volSteps !== undefined && { volSteps: options.volSteps },
  });

  const tPackDone = performance.now();
  if (process.env.REEF_TRACE_TIMING) {
    console.log(
      `[native] bvh/pack=${((tPackDone - tStart) / 1000).toFixed(2)}s verts=${packed.geometry.totalVerts} tris=${packed.geometry.totalTris} copies=${packed.geometry.copyCount} blasNodes=${packed.geometry.blasNodes.length / 8} tlasNodes=${packed.geometry.tlasNodes.length / 8}`,
    );
  }

  const hdr = drawNative(REEF_TRACE_WGSL, packed.bindings, [width, height], threads);

  if (process.env.REEF_TRACE_TIMING) {
    console.log(`[native] drawNative=${((performance.now() - tPackDone) / 1000).toFixed(2)}s`);
  }

  const depths = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) depths[i] = hdr[4 * i + 3]!;
  const developed = developUnderwaterFilm(hdr, width, height, packed.cardRgb, hints, depths);
  return {
    width,
    height,
    rgba: developed.rgba,
    metrics: {
      ...developed.metrics,
      renderedTriangles: packet.stats.totalTriangles,
    },
  };
}
