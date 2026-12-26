// Builds telescope transfer plans off the main thread. The angular pupil
// cache persists across requests, as it does in TelescopePass.
import type { OpticalGrid } from '../camera/observe/psf';
import { fadeIn } from './telescope-fade';
import { buildTransferPlan, transferBuffers, type KernelMaker, type TransferLimits } from './telescope-plan';

const pupils = new Map<string, Float32Array>();

self.onmessage = ({ data }: MessageEvent<{ key: string; grid: OpticalGrid; width: number; height: number; limits: TransferLimits; approximate?: boolean; first?: boolean }>) => {
  // Nothing like it is drawn yet: what is there first is sent first, and each step to the whole is a small one.
  const steps = data.first && !data.grid.bypass ? fadeIn(pupils) : undefined;
  let whole: KernelMaker | undefined;
  for (let s = steps?.next(); s; s = s.done ? undefined : steps!.next()) {
    if (s.done) { whole = s.value; break; }
    const plan = buildTransferPlan(data.grid, data.width, data.height, data.limits, pupils, data.approximate, s.value);
    (self as unknown as Worker).postMessage({ key: data.key, plan, first: true }, transferBuffers(plan));
  }
  const plan = buildTransferPlan(data.grid, data.width, data.height, data.limits, pupils, data.approximate, whole);
  (self as unknown as Worker).postMessage({ key: data.key, plan }, transferBuffers(plan));
};
