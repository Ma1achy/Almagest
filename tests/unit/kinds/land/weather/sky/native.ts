import { vi } from 'vitest';
import { recording } from '../../../../helpers/gpu';
import { drawNative } from '../../../../helpers/native';

interface Program { code: string; name: string }
interface Memory { words: Uint32Array }
const written: Record<string, number[]> = {
  inputs: [4, 5], tiles: [3], seen: [3], keep: [3], spread: [2, 3], finish: [4], blocks: [5], empty: [1], wider: [1], join: [2], stars: [3],
};

function dispatch({ name, code }: Program, bound: Map<number, Uint32Array>, x: number, y: number) {
  const entry = code.replace(/@compute @workgroup_size\([^)]+\) fn (\w+)\(@builtin\(global_invocation_id\) (\w+): vec3u\)/g,
    (match, fn, id) => fn === name ? match : 'fn ' + fn + '(' + id + ': vec3u)');
  const group = /@compute @workgroup_size\((\d+)(?:, (\d+))?\)/.exec(entry)!;
  const buffers = Array.from({ length: Math.max(...bound.keys()) + 1 }, (_, i) => bound.get(i) ?? new Uint32Array());
  const results = written[name]!.map(i => drawNative(entry, buffers, [x * Number(group[1]), y * Number(group[2] ?? 1)], 2, i));
  written[name]!.forEach((i, k) => buffers[i]!.set(new Uint32Array(results[k]!.buffer)));
}

export function nativeMaps(columns: (words: Float32Array) => void) {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, UNIFORM: 8 });
  return recording<GPUDevice>({
    limits: { maxStorageBufferBindingSize: 1 << 27, maxBufferSize: 1 << 27 },
    createShaderModule: ({ code }: GPUShaderModuleDescriptor) => ({ code }),
    createComputePipelineAsync: async ({ compute }: GPUComputePipelineDescriptor) => ({
      code: (compute.module as unknown as Program).code, name: compute.entryPoint, getBindGroupLayout: () => ({}),
    }),
    pushErrorScope() {},
    popErrorScope: async () => null,
    createBuffer({ size }: GPUBufferDescriptor) { return { size, words: new Uint32Array(size / 4), destroy() {} }; },
    createBindGroup({ entries }: GPUBindGroupDescriptor) {
      return new Map([...entries].map(({ binding, resource }) => [binding, (resource as unknown as { buffer: Memory }).buffer.words]));
    },
    createCommandEncoder: () => ({
      beginComputePass() {
        let program: Program, buffers: Map<number, Uint32Array>;
        return {
          setPipeline(p: Program) { program = p; },
          setBindGroup(_: number, data: Map<number, Uint32Array>) { buffers = data; },
          dispatchWorkgroups(x: number, y: number) {
            if (program.name === 'seen') columns(new Float32Array(buffers.get(2)!.buffer));
            dispatch(program, buffers, x, y);
          },
          end() {},
        };
      },
      copyBufferToBuffer(from: Memory, start: number, to: Memory, offset: number, size: number) {
        to.words.set(from.words.subarray(start / 4, (start + size) / 4), offset / 4);
      },
      finish() {},
    }),
    queue: {
      writeBuffer(to: Memory, first: number, source: ArrayBuffer | Float32Array, offset = 0, size = source.byteLength) {
        const data = source instanceof Float32Array ? new Uint32Array(source.buffer, source.byteOffset, source.length) : new Uint32Array(source, offset, size / 4);
        to.words.set(data, first / 4);
      },
      submit() {}, onSubmittedWorkDone: async () => {},
    },
  });
}
