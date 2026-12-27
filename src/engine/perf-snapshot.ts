import type { CpuStageTimingsMs, GpuPassTimingsMs } from './frame-telemetry';

export interface LodLevelCounts {
  l0: number;
  l1: number;
  l2: number;
  l3Plus: number;
  baseStars: number;
  octreeDynamic: number;
  totalActive: number;
}
export interface PerfMonitorSnapshot {
  sampleCount: number;
  fpsMean: number;
  fpsP50: number;
  rafP50Ms: number;
  rafP95Ms: number;
  rafP99Ms: number;
  rafMeanMs: number;
  rafMaxMs: number;
  lastRafMs: number;
  cpuP50Ms: number;
  cpuP95Ms: number;
  lastCpuStages: CpuStageTimingsMs;
  hasGpuTimestamps: boolean;
  gpuTimestampStatus: 'hardware-timestamp-query' | 'unsupported-by-browser';
  gpuSpanP50Ms: number;
  gpuSpanP95Ms: number;
  lastGpuPasses: GpuPassTimingsMs | null;
  droppedOver16_7: number;
  droppedOver25_0: number;
  longFramesOver50_0: number;
  mainThreadLongTasksOver50_0: number;
  maxMainThreadLongTaskMs: number;
  lodCounts: LodLevelCounts;
}
