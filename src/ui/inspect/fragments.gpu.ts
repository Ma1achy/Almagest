import { compiled, renderPipeline } from '../../engine/render/gpu/pipelines.gpu';
import { kinds } from '../../engine/render/debug-picture/draws';
import { NEAR_M } from '../../engine/render/debug-picture/view';
import type { BareSession } from '../../session/index';
import { succeeded } from '../../core/result';
import { unusable } from '../../session/agent-tools/answer';
import { replayed } from '../agent/frames/data.gpu';
import { fragmentShader } from './fragment-shader.dev';

// source: one 16-byte header and two vec4u per fragment, with a 1 MiB readback budget.
const TRACE_BYTES = 16 + 1024 * 1024;

export async function fragments(session: BareSession, x: number, y: number) {
  const { device } = session.gpu.lease!;
  device.pushErrorScope('validation');
  let result, error;
  try {
    result = await recorded(session, x, y);
  } finally {
    error = await device.popErrorScope();
  }
  return error ? unusable('Pixel readback failed. ' + error.message) : result;
}

async function recorded(session: BareSession, x: number, y: number) {
  const { device } = session.gpu.lease!, flat = session.flat!, format = navigator.gpu.getPreferredCanvasFormat();
  const module = device.createShaderModule({ label: 'Pixel', code: fragmentShader() });
  const pipes = await compiled(kinds.map(([name, topology, [vertex, fragment]]) => renderPipeline(device, name, {
    layout: 'auto', primitive: { topology },
    vertex: { module, entryPoint: vertex, constants: { nearM: NEAR_M } },
    fragment: { module, entryPoint: fragment, targets: [{ format, writeMask: 0 }] },
  })));
  if (!pipes.ok) return unusable(pipes.error.message);
  const { camera, buffers, web } = flat.host.rows;
  if (!camera) return unusable('No view to read. Wait for the picture');
  const draws = kinds.flatMap(([name], group) => {
    const buffer = buffers[group], count = flat.scene.groups[group]!.count;
    return [...name === 'Marks' ? Array.from(web.drawn(), slice => ({ ...slice, group, catalogue: true })) : [],
      ...buffer && count ? [{ group, buffer, count, first: 0, catalogue: false }] : []];
  });
  const look = replayed(session), kept: GPUBuffer[] = [];
  const make = (size: number, usage: number) => {
    const buffer = device.createBuffer({ size, usage });
    kept.push(buffer);
    return buffer;
  };
  try {
    const pitch = device.limits.minUniformBufferOffsetAlignment;
    const ids = make(Math.max(1, draws.length) * pitch, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    const tags = new Uint32Array(ids.size / 4);
    draws.forEach((_, i) => tags.set([x, y, i, 0], i * pitch / 4));
    device.queue.writeBuffer(ids, 0, tags);
    const trace = make(TRACE_BYTES, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
    const read = make(TRACE_BYTES + 16, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture: look.colour, origin: [x, y] }, { buffer: read }, [1, 1]);
    const pass = encoder.beginRenderPass({ colorAttachments: [{ view: look.colour.createView(), loadOp: 'load', storeOp: 'discard' }] });
    pass.setScissorRect(x, y, 1, 1);
    draws.forEach(({ group, buffer, first, count }, i) => {
      const pipe = pipes.value[group]!, [, topology, , binding] = kinds[group]!;
      pass.setPipeline(pipe);
      pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: camera } }, { binding, resource: { buffer } },
      ] }));
      pass.setBindGroup(1, device.createBindGroup({ layout: pipe.getBindGroupLayout(1), entries: [
        { binding: 0, resource: { buffer: trace } }, { binding: 1, resource: { buffer: ids, offset: i * pitch, size: 16 } },
      ] }));
      if (topology === 'triangle-strip') pass.draw(4, count, 0, first);
      else pass.draw(count);
    });
    pass.end();
    encoder.copyBufferToBuffer(trace, 0, read, 16, TRACE_BYTES);
    device.queue.submit([encoder.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const raw = read.getMappedRange(), bytes = new Uint8Array(raw), words = new Uint32Array(raw), floats = new Float32Array(raw);
    const screenRgb8 = Array.from(bytes.subarray(0, 3));
    if (format.startsWith('bgra')) screenRgb8.reverse();
    const count = words[4]!;
    if (count * 32 + 16 > TRACE_BYTES) return unusable('Too many overlapping fragments to audit (' + count + '). Reduce the picture density');
    const rows = Array.from({ length: count }, (_, i) => {
      const at = 8 + i * 8, draw = words[at]!, { group, catalogue, buffer } = draws[draw]!;
      const row = words[at + 4]!;
      return { draw, group, catalogue, rgba: words[at + 1]!, depth: floats[at + 2]!, depthM: 1 / floats[at + 3]!,
        row, source: catalogue ? web.sourceOf(buffer, row) : undefined, high: Array.from(words.subarray(at + 5, at + 8)) };
    });
    return succeeded({ screenRgb8, rows });
  } finally {
    for (const buffer of kept) buffer.destroy();
    look.drop();
  }
}
