import { vi } from 'vitest';
import { drawCameraWgslNative } from '../native-pass';

interface Store { readonly label: string; readonly size: number; data: ArrayBuffer; destroy(): void }
interface Dispatch { readonly code: string; readonly entry: string; readonly buffers: readonly { readonly buffer: Store; readonly offset: number }[]; readonly groups: readonly [number, number] }
interface Layout { readonly entries: readonly { readonly binding: number; readonly buffer: { readonly type: string } }[] }

export interface NativeDevice { readonly device: GPUDevice; readonly dispatched: string[]; run(work: (encoder: GPUCommandEncoder) => void): void; read(buffer: GPUBuffer): Float32Array<ArrayBuffer>; write(buffer: GPUBuffer, words: Float32Array<ArrayBuffer>): void }

/** A graphics device that runs each dispatch of the shipping shaders on the processor, in the order a queue has: writes first, then the passes. */
export function nativeDevice(threads = 2): NativeDevice {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, QUERY_RESOLVE: 8, MAP_READ: 16, UNIFORM: 32, INDIRECT: 64 });
  vi.stubGlobal('GPUShaderStage', { COMPUTE: 4, VERTEX: 1, FRAGMENT: 2 });
  const dispatched: string[] = [];
  const store = ({ label = '', size }: { label?: string; size: number }): Store => ({ label, size, data: new ArrayBuffer(size), destroy() {} });
  const write = (buffer: Store, at: number, source: ArrayBuffer | ArrayBufferView, from = 0, length?: number) => {
    const bytes = source instanceof ArrayBuffer ? new Uint8Array(source) : new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
    new Uint8Array(buffer.data).set(bytes.subarray(from, length === undefined ? undefined : from + length), at);
  };
  const device = {
    queue: { writeBuffer: write },
    createShaderModule: ({ code }: { code: string }) => ({ code }),
    createBindGroupLayout: (layout: Layout) => layout,
    createPipelineLayout: ({ bindGroupLayouts }: { bindGroupLayouts: readonly Layout[] }) => bindGroupLayouts[0],
    createComputePipeline: ({ layout, compute }: { layout: Layout; compute: { module: { code: string }; entryPoint: string } }) => ({ layout, code: compute.module.code, entry: compute.entryPoint }),
    createBuffer: store,
    createBindGroup: ({ layout, entries }: { layout: Layout; entries: readonly { binding: number; resource: { buffer: Store } }[] }) => {
      if (layout.entries.length !== entries.length || entries.some((entry, i) => entry.binding !== layout.entries[i]!.binding)) throw new Error('bind group does not match its layout');
      const written = entries.at(-1)!.resource.buffer;
      if (entries.slice(0, -1).some(entry => entry.resource.buffer === written)) throw new Error(`reads and writes ${written.label}`);
      return entries.map(entry => entry.resource.buffer);
    },
  };
  const perform = ({ code, entry, buffers, groups }: Dispatch) => {
    const size = /@workgroup_size\((\d+)(?:,\s*(\d+))?\)/.exec(code.slice(0, code.indexOf(`fn ${entry}(`)).split('@compute').at(-1)!)!;
    const views = buffers.map(({ buffer, offset }, i) => (i === 0 ? buffer.data.slice(offset, offset + 512) : buffer.data));
    const out = drawCameraWgslNative(code, views, [groups[0] * Number(size[1]), groups[1] * Number(size[2] ?? 1)], threads, entry);
    buffers.at(-1)!.buffer.data = out;
    dispatched.push(entry);
  };
  return {
    device: device as unknown as GPUDevice, dispatched,
    read: buffer => new Float32Array((buffer as unknown as Store).data.slice(0)),
    write: (buffer, words) => write(buffer as unknown as Store, 0, words),
    run(work) {
      const queued: Dispatch[] = [];
      let pipeline: { code: string; entry: string }, group: readonly Store[], offsets: readonly number[];
      work({
        beginComputePass: () => ({
          setPipeline: (next: typeof pipeline) => { pipeline = next; },
          setBindGroup: (_: number, next: readonly Store[], at: readonly number[] = []) => { group = next; offsets = at; },
          dispatchWorkgroups: (x: number, y = 1) => queued.push({ code: pipeline.code, entry: pipeline.entry, groups: [x, y], buffers: group.map((buffer, i) => ({ buffer, offset: i === 0 ? offsets[0] ?? 0 : 0 })) }),
          end() {},
        }),
      } as unknown as GPUCommandEncoder);
      for (const one of queued) perform(one);
    },
  };
}
