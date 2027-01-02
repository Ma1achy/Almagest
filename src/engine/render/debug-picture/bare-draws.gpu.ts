import { heard } from '../../../core/workers/spawn';
import { type Compiled, renderPipeline } from '../gpu/pipelines.gpu';
import { flat as code } from './code';
import { kinds } from './draws';
import { NEAR_M } from './view';

const pipelines = new WeakMap<GPUDevice, Map<GPUTextureFormat, readonly Promise<Compiled<GPURenderPipeline>>[]>>();
export function flatPipelines(device: GPUDevice, format: GPUTextureFormat) {
  let formats = pipelines.get(device);
  if (!formats) pipelines.set(device, formats = new Map());
  const previous = formats.get(format);
  if (previous) return previous;
  const module = device.createShaderModule({ label: 'Flat', code });
  const blend: GPUBlendState = {
    color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  };
  const made = kinds.map(([name, topology, [vertex, fragment]]) => renderPipeline(device, name, {
    label: name, layout: 'auto', primitive: { topology },
    vertex: { module, entryPoint: vertex, constants: { nearM: NEAR_M } },
    fragment: { module, entryPoint: fragment, targets: [{ format, blend }] },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater-equal' },
  }));
  formats.set(format, made);
  for (const one of made) heard(one.then(result => { if (!result.ok) formats.delete(format); }), 'The marks could not start');
  return made;
}
