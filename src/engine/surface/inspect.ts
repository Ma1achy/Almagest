import { renderPipeline } from '../gpu/pipelines';
import type { AnyKind } from '../kind';
import { cornersOf } from './draws';
import type { Draw } from './draw';
import { seeCode, type Pipes } from './pipes';

export function byThing(draws: readonly Draw[]) {
  const things = new Map<string, { key: string; kind: string; corners: number }>();
  for (const draw of draws) {
    const { key, kind } = draw.seen.entry;
    const item = things.get(key) ?? { key, kind: kind.id, corners: 0 };
    item.corners += cornersOf(draw);
    things.set(key, item);
  }
  return [...things.values()].sort((a, b) => b.corners - a.corners);
}

export const countFragments = `
@group(2) @binding(0) var<storage, read_write> triangles: array<atomic<u32>>;
@fragment fn count_triangles(c: Corner) -> @location(0) f32 {
  let pixel = (u32(eye.top) + u32(c.at.y)) * u32(eye.size.x) + u32(c.at.x);
  atomicAdd(&triangles[pixel], 1u);
  return 0.0;
}`;

export async function inspectTriangles(device: GPUDevice, pipes: Pipes, draws: Draw[], width: number, height: number,
  draw: (enc: GPUCommandEncoder, target: GPUTextureView, counts: GPUBindGroup, variants: Map<AnyKind, GPURenderPipeline>) => void) {
  const counter = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'storage' } }] });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [pipes.layout.see, pipes.layout.drawn, counter] });
  const variants = new Map<AnyKind, GPURenderPipeline>();
  for (const kind of new Set(draws.map(d => d.seen.entry.kind))) {
    const label = 'triangles ' + kind.id;
    const module = device.createShaderModule({ label, code: seeCode(kind) + countFragments });
    variants.set(kind, await renderPipeline(device, label, { label, layout, vertex: { module },
      fragment: { module, entryPoint: 'count_triangles', targets: [{ format: 'r8unorm', writeMask: 0 }] } }));
  }
  const size = width * height * 4;
  const buffer = device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const read = device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const target = device.createTexture({ size: [width, height], format: 'r8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT });
  try {
    const counts = device.createBindGroup({ layout: counter, entries: [{ binding: 0, resource: { buffer } }] });
    const enc = device.createCommandEncoder({ label: 'surface triangles' });
    draw(enc, target.createView(), counts, variants);
    enc.copyBufferToBuffer(buffer, 0, read, 0, size);
    device.queue.submit([enc.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    return { width, height, values: new Uint32Array(read.getMappedRange()).slice() };
  } finally { target.destroy(); read.destroy(); buffer.destroy(); }
}
