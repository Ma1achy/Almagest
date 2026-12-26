import { mark } from '../../core/start';
export { mark } from '../../core/start';
import { TARGET_MAX_TILE_PAIRS, TURB_3D_RES } from './limits';
import { computePipeline, perDevice } from './pipelines';
import turbulence from '../volume/shaders/bake-turbulence-3d.wgsl?raw';

export function devicePlan(adapter: GPUAdapter, pressure: number) {
  const l = adapter.limits;
  // Spill sorting and the telescope FFT use the full baseline compute profile.
  const minimum = {
    maxStorageBuffersPerShaderStage: 8, maxComputeWorkgroupStorageSize: 16384,
    maxComputeInvocationsPerWorkgroup: 256, maxComputeWorkgroupSizeX: 256,
    maxComputeWorkgroupSizeY: 16, maxTextureDimension3D: TURB_3D_RES,
    maxTextureDimension2D: 1024, maxBufferSize: 32 << 20,
    maxStorageBufferBindingSize: 32 << 20, maxComputeWorkgroupsPerDimension: 8192,
  };
  for (const [name, required] of Object.entries(minimum)) {
    if (l[name as keyof typeof minimum] < required) throw new Error(`Graphics limit ${name} requires ${required}`);
  }
  const storage = Math.min(l.maxBufferSize, l.maxStorageBufferBindingSize, TARGET_MAX_TILE_PAIRS * 4);
  const tier = pressure;
  // The clock on every level: a machine that has just lost its device is the one whose times matter.
  const optional: GPUFeatureName[] = tier ? ['timestamp-query'] : ['timestamp-query', 'float32-blendable'];
  return {
    tier,
    descriptor: {
      requiredFeatures: optional.filter(f => adapter.features.has(f)),
      requiredLimits: { maxStorageBufferBindingSize: storage, maxBufferSize: Math.min(l.maxBufferSize, 256 << 20) },
    },
  };
}

export const bakePipe = perDevice(device => computePipeline(device, 'bakePipe', {
  layout: 'auto', compute: { module: device.createShaderModule({ label: 'bake turbulence', code: turbulence }), entryPoint: 'main' },
}));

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
export function startDevice(prepare: (device: GPUDevice) => Promise<unknown> = bakePipe) {
  if (!globalThis.navigator?.gpu || first) return;
  first = askDevice(0, false);
  void first.device.then(d => d && prepare(d)).catch(() => {});
}
export function takeDevice() {
  const request = first;
  first = undefined;
  return request;
}
