import { attempt, attemptAsync, failed, succeeded, type Result } from '../../../../core/result';
import { computePipeline } from '../../../../engine/render/gpu/pipelines.gpu';
import { COPY_BYTES } from '../../../../engine/render/memory/room';
import { Lease } from '../../../../engine/render/gpu/lease.gpu';
import type { SkyTurn } from '../../../../engine/render/picture/sky-work.gpu';
import { GROUP, pieceOf } from '../columns/order';
import type { SkyInputs } from '../sky/inputs';
import { towardCode, FILL_BYTES, FILL_TILE, fillWords } from './fill';

type DepthFault = { kind: 'changed' } | { kind: 'depth'; level: number; cause: unknown };

export class TowardMaker {
  private constructor(private readonly d: GPUDevice, private readonly pipe: GPUComputePipeline) {}
  static async make(d: GPUDevice) {
    const label = 'cloud toward the star';
    const made = attempt(() => d.createShaderModule({ label, code: towardCode() }),
      cause => ({ kind: 'pipeline', label, cause, message: 'Could not open the star depth shader.' } as const));
    if (!made.ok) return made;
    const result = await computePipeline(d, label, { label, layout: 'auto', compute: { module: made.value, entryPoint: 'stars' } });
    return result.ok ? succeeded(new TowardMaker(d, result.value)) : result;
  }

  async fill(input: SkyInputs, store: GPUBuffer, turn: SkyTurn, baseWord = 0): Promise<Result<void, DepthFault>> {
    const device = this.d, label = 'cloud star depths', { vols, layout, eye, star, header } = input;
    const bytes = 4 * (header - layout.firstDepth);
    let level = 0, failure: DepthFault | undefined;
    const owned: GPUBuffer[] = [];
    const lease = new Lease(device, 0, cause => { failure = { kind: 'depth', level, cause }; });
    const fault = (cause: unknown): DepthFault => ({ kind: 'depth', level, cause });
    const room = (size: number, usage: number) => {
      const buffer = device.createBuffer({ label, size, usage });
      owned.push(buffer);
      return buffer;
    };
    const run = async (): Promise<Result<void, DepthFault>> => {
      const made = lease.scope(label, () => {
        const usage = GPUBufferUsage;
        const uniform = room(FILL_BYTES, usage.UNIFORM | usage.COPY_DST);
        const depths = room(bytes, usage.STORAGE | usage.COPY_SRC);
        const group = device.createBindGroup({ layout: this.pipe.getBindGroupLayout(0),
          entries: [store, store, uniform, depths].map((buffer, binding) => ({ binding, resource: { buffer } })) });
        return { uniform, depths, group };
      });
      await lease.settled();
      if (!made.ok) return failed(fault(made.error));
      if (failure) return failed(failure);
      const { uniform, depths, group } = made.value;
      for (const [index, vol] of vols.entries()) {
        const first = layout.depthOffsets[index]!;
        for (level = vol.levels - 1; level >= 0; level--) {
          const wide = vol.cells / GROUP;
          for (let offset = 0; offset < vol.cells ** 2;) {
            const batch = await turn('stars');
            if (!batch.ok) return batch;
            const cells = batch.value.room(GROUP ** 2, FILL_TILE ** 2);
            const { x, y, across, down, side, count } = pieceOf(offset, wide, wide, cells, 2);
            const sent = lease.scope(label, () => {
              device.queue.writeBuffer(uniform, 0, fillWords({ eye, star, vol, first, level, x, y, side, config: (baseWord + header) / 4 }));
              const encoder = device.createCommandEncoder({ label });
              const pass = encoder.beginComputePass({ label, timestampWrites: batch.value.begin?.(encoder) });
              pass.setPipeline(this.pipe);
              pass.setBindGroup(0, group);
              pass.dispatchWorkgroups(across, down);
              pass.end();
              batch.value.resolve?.(encoder);
              device.queue.submit([encoder.finish()]);
            });
            await lease.settled();
            if (!sent.ok) return failed(fault(sent.error));
            if (failure) return failed(failure);
            await device.queue.onSubmittedWorkDone();
            await batch.value.measured?.(count);
            offset += count;
          }
        }
      }
      for (let at = 0; at < bytes; at += COPY_BYTES) {
        const publish = await turn('publish');
        if (!publish.ok) return publish;
        const copied = lease.scope(label, () => {
          const encoder = device.createCommandEncoder({ label });
          encoder.copyBufferToBuffer(depths, at, store, 4 * (baseWord + layout.firstDepth) + at, Math.min(COPY_BYTES, bytes - at));
          device.queue.submit([encoder.finish()]);
        });
        await lease.settled();
        if (!copied.ok) return failed(fault(copied.error));
        if (failure) return failed(failure);
        await device.queue.onSubmittedWorkDone();
      }
      return failure ? failed(failure) : succeeded(undefined);
    };
    try {
      const made = await attemptAsync(run, fault);
      return made.ok ? made.value : made;
    } finally { for (const buffer of owned) buffer.destroy(); }
  }
}
