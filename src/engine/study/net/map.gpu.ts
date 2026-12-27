/** Pulsar nebulae by the formula of tools/objects/nebula-physics/ref/net.py: its random draws come from the old program (net.json), all else is worked out here and on the card. */
import data from './map.json';
import buildSrc from './build.wgsl?raw';
import { NET_N, type NetName, netShape } from './channels';

export async function makeNet(device: GPUDevice, name: NetName, n = NET_N): Promise<GPUTexture> {
  const o = data[name], s = netShape(o), C = GPUShaderStage.COMPUTE, U = GPUBufferUsage, module = device.createShaderModule({ code: buildSrc, label: 'pulsar nebula, its map' });
  const layout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform' } }, { binding: 1, visibility: C, buffer: { type: 'read-only-storage' } }, { binding: 2, visibility: C, buffer: { type: 'storage' } }] });
  const pipe = await device.createComputePipelineAsync({ layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }), compute: { module, entryPoint: 'maps' } });
  const J = 128, side = n + 2, stride = Math.ceil(side / 32) * 32, seeds = Float32Array.from([...o.big, ...o.small, ...o.waves]);
  const list = device.createBuffer({ size: seeds.byteLength, usage: U.STORAGE | U.COPY_DST }), cells = device.createBuffer({ size: 16 * stride * J, usage: U.STORAGE | U.COPY_SRC }), job = device.createBuffer({ size: 48, usage: U.UNIFORM | U.COPY_DST });
  device.queue.writeBuffer(list, 0, seeds);
  const map = device.createTexture({ label: 'pulsar nebula', size: [side, side, 2], dimension: '3d', format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  const group = device.createBindGroup({ layout, entries: [job, list, cells].map((buffer, binding) => ({ binding, resource: { buffer } })) });
  for (let y = 0; y < side; y += J) {
    const rows = Math.min(J, side - y), w = new Uint32Array(12); w.set([n, o.count, o.count * o.split, y]); new Float32Array(w.buffer).set([s.a, s.b, s.full, 0.06], 4); w[8] = rows; w[9] = stride; device.queue.writeBuffer(job, 0, w);
    const e = device.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0, group); p.dispatchWorkgroups(Math.ceil(side / 8), Math.ceil(rows / 8)); p.end();
    e.copyBufferToTexture({ buffer: cells, bytesPerRow: 8 * stride, rowsPerImage: rows }, { texture: map, origin: [0, y, 0] }, [side, rows, 2]);
    device.queue.submit([e.finish()]); await device.queue.onSubmittedWorkDone();
  }
  for (const b of [list, cells, job]) b.destroy();
  return map;
}
