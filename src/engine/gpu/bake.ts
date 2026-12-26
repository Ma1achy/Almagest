import { computePipeline, perDevice } from './pipelines';
import turbulence from '../volume/shaders/bake-turbulence-3d.wgsl?raw';

/** The photograph's first shader, the slowest to start: compiled as soon as there is a device. */
export const bakePipe = perDevice(device => computePipeline(device, 'bakePipe', {
  layout: 'auto', compute: { module: device.createShaderModule({ label: 'bake turbulence', code: turbulence }), entryPoint: 'main' },
}));
