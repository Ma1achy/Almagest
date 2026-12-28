import { mark } from '../../../core/tape/start';
import { attemptAsync, failed, succeeded, type Result } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import { devicePlan, type InsufficientLimit } from './memory/plan';

export { mark } from '../../../core/tape/start';

interface Connection { adapter: GPUAdapter; device: GPUDevice }
type RequestFault = InsufficientLimit | { kind: 'no-adapter' } | { kind: 'adapter'; cause: unknown }
  | { kind: 'device'; cause: unknown; features: GPUFeatureName[] };

export async function askDevice(pressure: number, reducedFeatures: boolean): Promise<Result<Connection, RequestFault>> {
  mark('request adapter');
  const request = await attemptAsync(() => navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }),
    cause => ({ kind: 'adapter', cause } as const));
  if (!request.ok) return request;
  const adapter = request.value;
  if (!adapter) return failed({ kind: 'no-adapter' });
  mark('adapter');
  const plan = devicePlan(adapter, pressure);
  if (!plan.ok) return plan;
  const { descriptor } = plan.value;
  if (reducedFeatures) descriptor.requiredFeatures = [];
  const features = descriptor.requiredFeatures;
  const device = await attemptAsync(() => adapter.requestDevice(descriptor), cause => ({ kind: 'device', cause, features } as const));
  if (!device.ok) return device;
  if (!device.value) return failed({ kind: 'device', cause: 'No graphics device available', features });
  mark('device');
  return succeeded({ adapter, device: device.value });
}

let first: ReturnType<typeof askDevice> | undefined;
export function startDevice(prepare: (device: GPUDevice) => Promise<unknown>) {
  if (!globalThis.navigator?.gpu || first) return;
  first = askDevice(0, false);
  heard(first.then(result => result.ok ? prepare(result.value.device) : undefined), 'The graphics device could not be prepared');
}
export function takeDevice() {
  const request = first;
  first = undefined;
  return request;
}
