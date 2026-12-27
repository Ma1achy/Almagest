import type { GpuPassTimingsMs } from '../frame-telemetry';
import { MAX_LOD_PASSES } from './frame-graph';

// Four pairs per supplementary layer leave the primary graph's slots intact.
export const FILTER_SLOTS = [20, 24];
export const TIMESTAMP_QUERY_COUNT = 62;

export function decodeGpuTimestamps(
  u64: BigUint64Array,
  baseWordOffset: number,
  activeMask: number,
): GpuPassTimingsMs {
  const durMs = (slot: number, after = 0n, start = slot): number => {
    if ((activeMask & (1 << slot)) === 0) return 0;
    const begin = u64[baseWordOffset + start * 2] ?? 0n;
    const b = after > begin ? after : begin;
    const e = u64[baseWordOffset + slot * 2 + 1] ?? 0n;
    if (b === 0n || e <= b) return 0;
    const ns = Number(e - b);
    return ns > 0 && ns < 5e9 ? ns * 1e-6 : 0;
  };

  let minBegin = 0n;
  let maxEnd = 0n;
  let beforeScene = 0n;
  for (let s = 0; s < TIMESTAMP_QUERY_COUNT / 2; s++) {
    if ((activeMask & (1 << s)) === 0) continue;
    const b = u64[baseWordOffset + s * 2] ?? 0n;
    const e = u64[baseWordOffset + s * 2 + 1] ?? 0n;
    if (b > 0n && e >= b) {
      if (minBegin === 0n || b < minBegin) minBegin = b;
      if (e > maxEnd) maxEnd = e;
      if (s < 18 && s !== 13 && s !== 15 && s !== 14 && s !== 16 && e > beforeScene) beforeScene = e;
    }
  }
  const spanNs = maxEnd > minBegin && minBegin > 0n ? Number(maxEnd - minBegin) : 0;
  const gpuSpanMs = spanNs > 0 && spanNs < 5e9 ? spanNs * 1e-6 : 0;

  let lodSpawnMs = 0;
  for (let s = 0; s < MAX_LOD_PASSES; s++) {
    lodSpawnMs += durMs(s);
  }
  const clearMs = durMs(5);
  const cullCountMs = durMs(6);
  const extSplatMs = durMs(7);
  const extResolveMs = durMs(8);
  const dustVolumeMs = durMs(29);
  const dustDepositMs = durMs(30);
  const prefixMs = durMs(9);
  const scatterMs = durMs(10);
  const sortMs = durMs(11);
  const rasterTilesMs = durMs(12);
  const telescopeMs = durMs(13);
  const autoExposureMs = durMs(18);
  const lookMs = durMs(15);
  const filmMs = durMs(14);
  // Metal can timestamp the full-screen triangle during earlier compute.
  // Bound fragment time by its own dependencies, never a later convolution.
  const end = (slot: number) =>
    activeMask & (1 << slot) ? (u64[baseWordOffset + 2 * slot + 1] ?? 0n) : 0n;
  const fieldTilesMs = durMs(28);
  // Field tiles depend on nothing the march writes, so Metal may run them
  // before the dust deposit and march. The scene draw still waits for the
  // raster: bound it by both, or it absorbs the march.
  const sceneAfter = end(28) > beforeScene ? end(28) : beforeScene;
  const sceneMs = durMs(19, sceneAfter);
  const composeSkyMs = durMs(16, end(15) || end(18) || end(13) || end(19) || beforeScene);
  let filterRasterMs = 0;
  let filterSceneMs = 0;
  let filterTelescopeMs = 0;
  for (const slot of FILTER_SLOTS) {
    // Include list reconstruction between clear and the last spill worker.
    filterRasterMs += durMs(slot + 1, 0n, slot);
    filterSceneMs += durMs(slot + 2, end(slot + 1));
    filterTelescopeMs += durMs(slot + 3);
  }

  const splatsCullSortMs = lodSpawnMs + clearMs + cullCountMs + prefixMs + scatterMs + sortMs;
  const rasterMs = rasterTilesMs + filterRasterMs;
  const volumetricsMs = extSplatMs + extResolveMs + dustVolumeMs + dustDepositMs;
  const composeMs =
    fieldTilesMs + composeSkyMs + autoExposureMs + lookMs + telescopeMs + sceneMs + filterTelescopeMs + filterSceneMs + filmMs;
  const totalPassesMs = splatsCullSortMs + rasterMs + volumetricsMs + composeMs;

  return {
    splatsCullSortMs,
    rasterMs,
    volumetricsMs,
    composeMs,
    totalPassesMs,
    gpuSpanMs: gpuSpanMs > 0 ? gpuSpanMs : totalPassesMs,
    subpasses: {
      lodSpawnMs,
      clearMs,
      cullCountMs,
      extSplatMs,
      extResolveMs,
      dustVolumeMs,
      dustDepositMs,
      prefixMs,
      scatterMs,
      sortMs,
      rasterTilesMs,
      filterRasterMs,
      filterSceneMs,
      filterTelescopeMs,
      fieldTilesMs,
      sceneMs,
      telescopeMs,
      autoExposureMs,
      lookMs,
      composeSkyMs,
      filmMs,
    },
  };
}
