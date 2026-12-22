// Builds telescope transfer plans off the main thread. The angular pupil
// cache persists across requests, as it does in TelescopePass.
import type { OpticalGrid } from '../observe/psf';
import { buildTransferPlan, transferBuffers, type PyramidMode, type TransferLimits } from './telescope-plan';

const pupils = new Map<string, Float32Array>();

self.onmessage = ({ data }: MessageEvent<{ key: string; grid: OpticalGrid; width: number; height: number; limits: TransferLimits; approximate?: boolean; pyramidMode?: PyramidMode }>) => {
  const plan = buildTransferPlan(data.grid, data.width, data.height, data.limits, pupils, data.approximate, data.pyramidMode);
  (self as unknown as Worker).postMessage({ key: data.key, plan }, transferBuffers(plan));
};
