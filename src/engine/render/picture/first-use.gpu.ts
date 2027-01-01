import { attemptAsync } from '../../../core/result';
import { makesOnChip } from '../gpu/processor';

// source: OURS, more than one item of any table of the picture's passes, and than their numbers
const TABLE_BYTES = 1024;

export interface FirstUse { readonly label: string; readonly pipeline: GPUComputePipeline; readonly layout: GPUBindGroupLayout; readonly uses: readonly ('dynamic-uniform' | 'read' | 'write')[]; readonly uniformBytes: number }

// source: MEASURED on an M3 (31 December 2026), the first use of 'Compose light tiles' takes some 160 ms on the wall for 1 to 2 ms of work, and no later one does. Used here once with a picture of no pixels, on empty tables of its own, a pass turns back at once: that moves the wait to where no picture is due, and does not shorten it
export async function useOnce(device: GPUDevice, passes: readonly FirstUse[]): Promise<void> {
  if (!makesOnChip(device.adapterInfo)) return;
  const tables: GPUBuffer[] = [], table = (label: string, usage: GPUBufferUsageFlags) => { const made = device.createBuffer({ label, size: TABLE_BYTES, usage }); tables.push(made); return made; };
  await attemptAsync(async () => {
    const encoder = device.createCommandEncoder({ label: 'First uses' });
    for (const { label, pipeline, layout, uses, uniformBytes } of passes) {
      const pass = encoder.beginComputePass({ label: 'First use of ' + label });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, device.createBindGroup({ label: 'First use of ' + label, layout, entries: uses.map((use, binding) => ({ binding, resource: use === 'dynamic-uniform'
        ? { buffer: table(label + ', no pixels', GPUBufferUsage.UNIFORM), size: uniformBytes } : { buffer: table(label + ', empty', GPUBufferUsage.STORAGE) } })) }), [0]);
      pass.dispatchWorkgroups(1);
      pass.end();
    }
    device.queue.submit([encoder.finish()]);
    await device.queue.onSubmittedWorkDone();
  }, cause => ({ kind: 'first use', cause } as const));
  for (const made of tables) made.destroy();
}
