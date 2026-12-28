import { succeeded, broken } from '../../../../core/result';
import { isAccepted } from '../../../../makers/galaxy/generator';
import { acceptedGasPasses } from '../../accepted/gas/compute.gpu';
import { compiled, computePipeline, perDevice } from '../../../gpu/pipelines.gpu';
import source from '../../../../makers/galaxy/physics/dust/gas/maps.wgsl?raw';
import { type AnalyticDiscGas } from '../../../../makers/galaxy/physics/gas/field';
import { DIG_GRID, GAS_MAP_R } from '../../../../makers/galaxy/physics/dust/gas/maps';
import { gasInputs } from '../../../../makers/galaxy/physics/dust/gas/inputs';

export interface GasTextures {
  map: GPUTexture;
  aux: GPUTexture;
  params: GPUBuffer;
  clouds: GPUBuffer;
  destroy(): void;
}

function upload(device: GPUDevice, values: Float32Array, usage: GPUBufferUsageFlags = GPUBufferUsage.STORAGE) {
  const buffer = device.createBuffer({ label: 'gas map input', size: values.byteLength, usage, mappedAtCreation: true });
  new Float32Array(buffer.getMappedRange()).set(values);
  buffer.unmap();
  return buffer;
}

function outputs(device: GPUDevice, n: number, params: Float32Array, clouds: Float32Array): GasTextures {
  const texture = () => device.createTexture({ label: 'gas map, working', size: [n, n], format: 'rgba32float',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.COPY_SRC });
  const map = texture(), aux = texture();
  const uniform = upload(device, params, GPUBufferUsage.UNIFORM), catalogue = upload(device, clouds);
  return { map, aux, params: uniform, clouds: catalogue,
    destroy() { map.destroy(); aux.destroy(); uniform.destroy(); catalogue.destroy(); } };
}

export const createGasMapBuilder = perDevice(async (device: GPUDevice) => {
  const module = device.createShaderModule({ code: source, label: 'Gas map rasteriser' });
  const pipeline = (entryPoint: string) => computePipeline(device, `gas ${entryPoint}`, {
    layout: 'auto', compute: { module, entryPoint }, label: entryPoint,
  });
  const made = await compiled([pipeline('rings'), pipeline('digGather'), pipeline('digSpread'), pipeline('finish')]);
  if (!made.ok) return made;
  const [rings, digGather, digSpread, finish] = made.value;
  const old = await acceptedGasPasses(device, (n, params, clouds) => outputs(device, n, params, clouds), values => upload(device, values));
  if (!old.ok) return old;
  return succeeded((gas: AnalyticDiscGas, ctx = gas.frame, n = GAS_MAP_R, ready?: ReturnType<typeof gasInputs>): GasTextures => {
    if (!Number.isInteger(n) || n < 2 || n > 512 || (n & (n - 1))) broken('Expected power of two, 2..512', RangeError);
    const inputs = ready ?? gasInputs(gas, ctx, n);
    if (isAccepted(ctx.params)) return old.value(inputs, n);
    const { data, list, params, clouds, count, leaks } = inputs;
    const rows = upload(device, data), sparse = upload(device, list);
    const weights = device.createBuffer({ label: 'gas map weights', size: 16 * n * n * count, usage: GPUBufferUsage.STORAGE });
    const grid = Math.min(DIG_GRID, n), dig = device.createBuffer({ label: 'gas map diffuse', size: 8 * grid * grid, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(dig, 4 * grid * grid, leaks.grid);
    const result = outputs(device, n, params, clouds);
    const encoder = device.createCommandEncoder();
    const dispatch = (pipe: GPUComputePipeline, entries: GPUBindGroupEntry[], x: number, y: number) => {
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipe);
      pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries }));
      pass.dispatchWorkgroups(x, y);
      pass.end();
    };
    const common = [{ binding: 0, resource: { buffer: rows } }, { binding: 2, resource: { buffer: weights } }];
    dispatch(rings, [...common, { binding: 1, resource: { buffer: sparse } }], n, count);
    const layer = { binding: 5, resource: { buffer: dig } };
    dispatch(digGather, [...common, layer], Math.ceil(grid / 8), Math.ceil(grid / 8));
    dispatch(digSpread, [common[0]!, layer], Math.ceil(grid / 8), Math.ceil(grid / 8));
    dispatch(finish, [...common, layer, { binding: 1, resource: { buffer: sparse } },
      { binding: 3, resource: result.map.createView() }, { binding: 4, resource: result.aux.createView() }], Math.ceil(n / 8), Math.ceil(n / 8));
    device.queue.submit([encoder.finish()]);
    rows.destroy(); sparse.destroy(); weights.destroy(); dig.destroy();
    return result;
  });
});
