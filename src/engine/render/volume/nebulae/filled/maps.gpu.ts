import { broken } from '../../../../../core/result';
import lattice from '../../../../../core/random/lattice.wgsl?raw';
import gas from '../../../nebulae/planetary/gas.wgsl?raw';
import { computePipeline } from '../../../gpu/pipelines.gpu';
import build from '../shaders/filled-build.wgsl?raw';
import { NEBULA_FORM, type FilledShape } from '../contract';
import type { MadeMap } from '../maps.gpu';
import type { FilledGas } from './gas';

export const filledBuildCode = () => [lattice, gas, build].join('\n');
export const ENTRIES = ['fb_gas', 'fb_need', 'fb_spend', 'fb_light', 'fb_veil', 'fb_whole'] as const;
type Entry = (typeof ENTRIES)[number];
const SUMS = 6, STATE = 8, JOB_WORDS = 8;
// source: OURS, sixteen rows of directions stay far under the time a browser gives one submission; a wait stands behind whole pictures in the queue, so sixteen pieces go in between two
const ROWS_AT_ONCE = 16, PIECES_A_WAIT = 16;

export const fineWords = (n: number, m: number) => (n + 2) ** 2 * m;
export const veilWords = (n: number, m: number) => (n / 2 + 2) ** 2 * m / 2;
export const workFloats = (n: number, m: number) => 2 * n * n * m + SUMS * n * n;
export const jobOf = ({ n, m, rows, stamps, seed }: FilledGas, first: number, down: number) => Uint32Array.of(n, m, first, down, stamps, rows, rows + 2 * stamps, seed);

export function madeFilled(key: string, { n, m, reach, globules }: FilledGas, cells: Uint32Array, state: ArrayLike<number>): MadeMap {
  const words = new Uint32Array(4 * Math.ceil(cells.length / 4) + (globules.count ? globules.data.length : 0));
  words.set(cells);
  if (globules.count) words.set(globules.data, words.length - globules.data.length);
  const shape: FilledShape = { form: NEBULA_FORM.filled, n, m, reach, rms: state[5]! * reach, whole: [state[1]!, state[2]!, state[3]!, state[4]!] };
  return { shape, block: { key: `${key}/${n}`, revision: 0, data: new Float32Array(words.buffer) } };
}

export class FilledMaker {
  private pipes?: Promise<{ layout: GPUBindGroupLayout; of: Record<Entry, GPUComputePipeline> }>;
  constructor(private readonly device: GPUDevice) {}

  private open() {
    return this.pipes ??= (async () => {
      const { device } = this, visibility = GPUShaderStage.COMPUTE, label = 'Gas of a nebula';
      const layout = device.createBindGroupLayout({ label, entries: [
        { binding: 0, visibility, buffer: { type: 'uniform' } },
        ...[1, 2, 3].map(binding => ({ binding, visibility, buffer: { type: 'storage' as const } })),
        { binding: 4, visibility, buffer: { type: 'read-only-storage' } },
      ] });
      const module = device.createShaderModule({ label, code: filledBuildCode() }), pipelines = device.createPipelineLayout({ bindGroupLayouts: [layout] });
      const made = await Promise.all(ENTRIES.map(async entryPoint => {
        const pipeline = await computePipeline(device, label + ' ' + entryPoint, { layout: pipelines, compute: { module, entryPoint } });
        return [entryPoint, pipeline.ok ? pipeline.value : broken(pipeline.error.message)] as const;
      }));
      return { layout, of: Object.fromEntries(made) as Record<Entry, GPUComputePipeline> };
    })();
  }

  async build(key: string, filled: FilledGas): Promise<MadeMap> {
    const { layout, of } = await this.open(), { device } = this, { n, m, own } = filled, U = GPUBufferUsage, held: GPUBuffer[] = [];
    const room = (size: number, usage: GPUBufferUsageFlags) => { const buffer = device.createBuffer({ label: 'Gas of a nebula', size: 16 * Math.ceil(size / 16), usage }); held.push(buffer); return buffer; };
    try {
      const wordsMade = fineWords(n, m) + veilWords(n, m), kept = U.STORAGE | U.COPY_SRC;
      const work = room(4 * workFloats(n, m), U.STORAGE), cells = room(4 * wordsMade, kept), state = room(4 * STATE, kept), rows = room(own.byteLength, U.STORAGE | U.COPY_DST);
      device.queue.writeBuffer(rows, 0, own);
      let pieces = 0;
      const run = async (entries: readonly Entry[], side: number) => {
        for (let first = 0; first < side; first += ROWS_AT_ONCE) {
          const down = Math.min(ROWS_AT_ONCE, side - first), job = room(4 * JOB_WORDS, U.UNIFORM | U.COPY_DST);
          device.queue.writeBuffer(job, 0, jobOf(filled, first, down));
          const encoder = device.createCommandEncoder({ label: 'Gas of a nebula' }), pass = encoder.beginComputePass({ label: 'Gas of a nebula' });
          pass.setBindGroup(0, device.createBindGroup({ layout, entries: [job, work, cells, state, rows].map((buffer, binding) => ({ binding, resource: { buffer } })) }));
          for (const entry of entries) { pass.setPipeline(of[entry]); pass.dispatchWorkgroups(side > 1 ? Math.ceil(side / 8) : 1, side > 1 ? Math.ceil(down / 8) : 1); }
          pass.end();
          device.queue.submit([encoder.finish()]);
          if (++pieces % PIECES_A_WAIT === 0) await device.queue.onSubmittedWorkDone();
        }
      };
      await run(['fb_gas'], n);
      await run(['fb_need'], 1);
      await run(['fb_spend'], n);
      await run(['fb_light'], n + 2);
      await run(['fb_veil'], n / 2 + 2);
      await run(['fb_whole'], 1);
      const back = room(4 * (wordsMade + STATE), U.COPY_DST | U.MAP_READ), encoder = device.createCommandEncoder({ label: 'Gas of a nebula' });
      encoder.copyBufferToBuffer(cells, 0, back, 0, 4 * wordsMade);
      encoder.copyBufferToBuffer(state, 0, back, 4 * wordsMade, 4 * STATE);
      device.queue.submit([encoder.finish()]);
      await back.mapAsync(GPUMapMode.READ);
      const made = back.getMappedRange();
      return madeFilled(key, filled, new Uint32Array(made, 0, wordsMade), new Float32Array(made, 4 * wordsMade, STATE).slice());
    } finally { for (const buffer of held) buffer.destroy(); }
  }
}
