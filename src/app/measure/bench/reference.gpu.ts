import { attempt, succeeded } from '../../../core/result';
import { FlatTime } from '../../../engine/render/debug-picture/time.gpu';
import { computePipeline } from '../../../engine/render/gpu/pipelines.gpu';
import { unusable } from '../../../session/agent-tools/answer';

// source: fixed benchmark workload, 64 groups of 64 lanes, 1024 dependent additions apiece
const groups = 64, lanes = 64, terms = 1024;
export const sumAdditions = groups * lanes * terms;

const code = /* wgsl */`
@group(0) @binding(0) var<storage, read_write> sums: array<f32>;
@compute @workgroup_size(${lanes}) fn main(@builtin(global_invocation_id) id: vec3u) {
  var sum = 0.0;
  for (var i = 1u; i <= ${terms}u; i++) {
    sum += 1.0 / f32(id.x + i);
  }
  sums[id.x] = sum;
}`;

export async function referenceSum(device: GPUDevice) {
  if (!device.features.has('timestamp-query')) return succeeded(null);
  const label = 'Bench reference sum';
  const problem = (cause: unknown) => ({ kind: 'usage', say: label + ' failed. ' + String(cause) } as const);
  const module = attempt(() => device.createShaderModule({ label, code }), problem);
  if (!module.ok) return module;
  const pipeline = await computePipeline(device, label, { label, layout: 'auto', compute: { module: module.value, entryPoint: 'main' } });
  if (!pipeline.ok) return unusable(pipeline.error.message);
  const time = new FlatTime(device, {});
  const made = attempt(() => device.createBuffer({ label, size: groups * lanes * Float32Array.BYTES_PER_ELEMENT, usage: GPUBufferUsage.STORAGE }), problem);
  if (!made.ok) return made;
  const destroy = () => { time.destroy(); made.value.destroy(); };
  const group = attempt(() => device.createBindGroup({ layout: pipeline.value.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: made.value } }] }), problem);
  if (!group.ok) { destroy(); return group; }
  return succeeded({
    destroy,
    async measure(frame: number) {
      const submitted = attempt(() => {
        const encoder = device.createCommandEncoder();
        time.begin(1);
        const pass = encoder.beginComputePass({ label, timestampWrites: time.forPass(0) });
        pass.setPipeline(pipeline.value);
        pass.setBindGroup(0, group.value);
        pass.dispatchWorkgroups(groups);
        pass.end();
        time.resolve(encoder);
        device.queue.submit([encoder.finish()]);
        time.measure(frame);
      }, problem);
      if (!submitted.ok) return submitted;
      await time.pending;
      return time.frame === frame && time.ms !== null ? succeeded(time.ms) : unusable('Could not read the reference timestamp');
    },
  });
}
