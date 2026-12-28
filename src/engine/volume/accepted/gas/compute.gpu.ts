import { succeeded } from '../../../../core/result';
/** The accepted gas maps on the graphics card, as in f69cebb74. Used through engine/volume/dust/gas/compute.gpu.ts. */
import source from '../../../../makers/galaxy/generator/gas/maps.wgsl?raw';
import { compiled, computePipeline } from '../../../../engine/gpu/pipelines.gpu';
import type { GasTextures } from '../../dust/gas/compute.gpu';
import { acceptedInputs } from '../../../../makers/galaxy/generator/gas/inputs';

export async function acceptedGasPasses(device: GPUDevice, outputs: (n: number, params: Float32Array, clouds: Float32Array) => GasTextures, upload: (values: Float32Array) => GPUBuffer) {
  const module = device.createShaderModule({ code: source, label: 'Gas map rasteriser, accepted' });
  const pipeline = (entryPoint: string) => computePipeline(device, `gas accepted ${entryPoint}`, { layout: 'auto', compute: { module, entryPoint }, label: entryPoint });
  const made = await compiled([pipeline('rings'), pipeline('finish')]);
  if (!made.ok) return made;
  const [rings, finish] = made.value;
  return succeeded((inputs: Pick<ReturnType<typeof acceptedInputs>, 'data' | 'list' | 'params' | 'clouds' | 'count'>, n: number): GasTextures => {
    const { data, list, params, clouds, count } = inputs, rows = upload(data), sparse = upload(list);
    const weights = device.createBuffer({ label: 'gas map weights', size: 16 * n * n * count, usage: GPUBufferUsage.STORAGE }), result = outputs(n, params, clouds), encoder = device.createCommandEncoder();
    const dispatch = (pipe: GPUComputePipeline, entries: GPUBindGroupEntry[], x: number, y: number) => {
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipe);
      pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries }));
      pass.dispatchWorkgroups(x, y);
      pass.end();
    };
    const common = [{ binding: 0, resource: { buffer: rows } }, { binding: 1, resource: { buffer: sparse } }, { binding: 2, resource: { buffer: weights } }];
    dispatch(rings, common, n, count);
    dispatch(finish, [...common, { binding: 3, resource: result.map.createView() }, { binding: 4, resource: result.aux.createView() }], Math.ceil(n / 8), Math.ceil(n / 8));
    device.queue.submit([encoder.finish()]);
    rows.destroy(); sparse.destroy(); weights.destroy();
    return result;
  });
}
