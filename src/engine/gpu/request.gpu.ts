import { mark } from '../../core/start';
import { devicePlan } from './memory/plan';

export { mark } from '../../core/start';

export function askDevice(pressure: number, reducedFeatures: boolean) {
  let asked = false;
  mark('request adapter');
  const adapter = navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  const device = adapter.then(async a => {
    if (!a) return;
    mark('adapter');
    const { descriptor } = devicePlan(a, pressure);
    if (reducedFeatures) descriptor.requiredFeatures = [];
    asked = true;
    const d = await a.requestDevice(descriptor);
    mark('device');
    return d;
  });
  const discard = () => { void device.then(d => d?.destroy(), () => {}); };
  void device.catch(() => {});
  return { adapter, device, asked: () => asked, discard };
}

let first: ReturnType<typeof askDevice> | undefined;
export function startDevice(prepare: (device: GPUDevice) => Promise<unknown>) {
  if (!globalThis.navigator?.gpu || first) return;
  first = askDevice(0, false);
  void first.device.then(d => d && prepare(d)).catch(() => {});
}
export function takeDevice() {
  const request = first;
  first = undefined;
  return request;
}
