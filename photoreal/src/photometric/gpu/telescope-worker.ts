// Builds telescope transfer plans off the main thread. The angular pupil
// cache persists across requests, as it does in TelescopePass.
import type { OpticalGrid } from '../observe/psf';
import { buildTransferPlan, transferBuffers, type TransferLimits } from './telescope-plan';

const pupils = new Map<string, Float32Array>();

self.onmessage = ({ data }: MessageEvent<{ key: string; grid: OpticalGrid; width: number; height: number; limits: TransferLimits; approximate?: boolean; first?: boolean }>) => {
  // The middle of a wide kernel is there in a fraction of the time: it is drawn with until the whole is.
  if (data.first) {
    const plan = buildTransferPlan(data.grid, data.width, data.height, data.limits, pupils, data.approximate, 'middle');
    (self as unknown as Worker).postMessage({ key: data.key, plan, first: true }, transferBuffers(plan));
  }
  const plan = buildTransferPlan(data.grid, data.width, data.height, data.limits, pupils, data.approximate);
  (self as unknown as Worker).postMessage({ key: data.key, plan }, transferBuffers(plan));
};
