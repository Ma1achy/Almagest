import type { Contents } from './contents';
import type { CameraStarfieldStats } from '../../../makers/cosmos/galaxy/subsystems/stars/camera-starfield';

export interface CpuStageTimingsMs {
  hierarchyMs: number;
  starfieldMs: number;
  uniformUploadMs: number;
  lodSpawnCpuMs: number;
  totalMs: number;
}
export interface GpuSubpassTimingsMs {
  lodSpawnMs: number;
  clearMs: number;
  cullCountMs: number;
  extinctionMs: number;
  extResolveMs: number;
  dustVolumeMs?: number;
  dustDepositMs?: number;
  prefixMs: number;
  scatterMs: number;
  sortMs: number;
  rasterTilesMs: number;
  filterRasterMs: number;
  filterSceneMs: number;
  filterTelescopeMs: number;
  fieldTilesMs?: number;
  sceneMs: number;
  telescopeMs: number;
  autoExposureMs?: number;
  lookMs?: number;
  composeSkyMs: number;

  filmMs?: number;
}
export interface GpuPassTimingsMs {
  pointsCullSortMs: number;
  rasterMs: number;
  volumetricsMs: number;
  composeMs: number;
  totalPassesMs: number;
  gpuSpanMs: number;
  subpasses: GpuSubpassTimingsMs;
}
export interface FrameTelemetry {
  contents?: Contents;
  exposure?: { readonly settled: boolean };
  backend: 'webgpu' | 'canvas2d-fallback';
  baseStarCount: number;
  activeMarkCount: number;
  hierarchy: HierarchyStats;
  starfield: CameraStarfieldStats;
  modelRebuilds: number;
  cpuMs: number;
  frameMs: number;
  hasFloat32Blendable: boolean;
  hasTimestampQuery?: boolean;
  cpuStages?: CpuStageTimingsMs;
  gpuPasses?: GpuPassTimingsMs | null;

  held?: boolean;

  coarse?: boolean;
  stands?: boolean;

  waiting?: boolean;

  unfinished?: boolean;

  preparing?: boolean;
  dustAccumulating?: boolean;

  opticsPending?: boolean;

  detectorOnly?: boolean;
}
export interface HierarchyStats {
  activeL0: number;
  activeL1: number;
  activeL2: number;
  activeL3?: number;
  residentBlocks: number;
  maxBlocks: number;
  cacheHits: number;
  cacheMisses: number;
  spawnsThisFrame: number;
  visibleBricks: number;
  culledBricks: number;
}
