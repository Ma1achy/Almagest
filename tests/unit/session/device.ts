import type { BareAnswer, BareRequest } from '../../../src/engine/render/frame/choice';
import { mockGpuDevice } from '../helpers/gpu';
import { stubRecordingWorker } from '../helpers/worker';

export function simulated(timestamps = false) {
  const gpu = mockGpuDevice(timestamps);
  const worker = stubRecordingWorker<BareRequest, BareAnswer>();
  return { ...gpu, sent: worker.sent, deliver: worker.deliver };
}
