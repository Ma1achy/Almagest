import { computePipeline } from '../../gpu/pipelines.gpu';
import { carryCode, meanCode } from '../shader-code';

type MeanLayouts = Readonly<Record<'mean' | 'carry', GPUBindGroupLayout>>;
export interface MeanPipes { readonly layouts: MeanLayouts; readonly take: GPUComputePipeline; readonly keep: GPUComputePipeline; readonly show: GPUComputePipeline; readonly carry: GPUComputePipeline }

export interface GpuFrameBuffers {
  readonly width: number;
  readonly height: number;
  readonly picture: GPUBuffer;
  readonly hits: GPUBuffer;
  readonly meter: GPUBuffer;
  readonly reproject: GPUBuffer;
}

export const MEAN_PIPELINES = 4;

export function makeMeanPipes(device: GPUDevice) {
  const layout = (label: string, reads: readonly number[], writes: readonly number[]) => device.createBindGroupLayout({ label, entries: [
    { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform', hasDynamicOffset: true } },
    ...[...reads.map(binding => ({ binding, type: 'read-only-storage' as const })), ...writes.map(binding => ({ binding, type: 'storage' as const }))]
      .sort((a, b) => a.binding - b.binding).map(({ binding, type }) => ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type } })),
  ] });
  const layouts: MeanLayouts = { mean: layout('Mean in the pixels', [2, 3, 7, 8], [1, 4, 5, 6]), carry: layout('Carry the picture on', [2, 5, 7], [6, 8]) };
  const mean = device.createShaderModule({ label: 'Mean in the pixels', code: meanCode() }), carry = device.createShaderModule({ label: 'Carry the picture on', code: carryCode() });
  const pipe = (label: string, of: keyof MeanLayouts, module: GPUShaderModule, entryPoint: string) => computePipeline(device, label, {
    label, layout: device.createPipelineLayout({ label, bindGroupLayouts: [layouts[of]] }), compute: { module, entryPoint },
  });
  return { layouts, pipes: [pipe('Take a look at the solids', 'mean', mean, 'takeLook'), pipe('Keep the mean for the next picture', 'mean', mean, 'keepMean'), pipe('Show the mean in the pixels', 'mean', mean, 'showMean'), pipe('Carry the picture on', 'carry', carry, 'carryPicture')] as const };
}
