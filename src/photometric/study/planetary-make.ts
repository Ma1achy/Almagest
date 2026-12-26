/** Makes the grid of a planetary nebula on the card (planetary-build.wgsl), in strips of directions so that no pass is long. */
import hostSrc from '../../shaders/photometric/study/host.wgsl?raw';
import gasSrc from '../../shaders/photometric/study/planetary-gas.wgsl?raw';
import buildSrc from '../../shaders/photometric/study/planetary-build.wgsl?raw';
import { gridKnots, type WholeNebula } from './planetary';

/** Directions (n x n) and radii: the old pictures' own, and what a card with less room takes. n: a multiple of 128, for the rows of a copy. */
export const PLANETARY_GRIDS = [[512, 256], [384, 192], [256, 128]] as const;
/** Most bytes at once: density, the star's light twice, the finished grid. */
/** The finished grid alone. A browser clears a new texture of this format through one buffer, so more than a buffer may hold loses the device. */
export const gridBytes = (n: number, m: number) => 4 * (n + 2) ** 2 * (2 * m + 1);
/** The finest grid that fits: `room` bytes in all, `buffer` the device's largest buffer. */
export const planetaryGrid = (room: number, buffer: number): readonly [n: number, m: number] => PLANETARY_GRIDS.find(([n, m]) => planetaryBytes(n, m) <= room && gridBytes(n, m) <= buffer) ?? PLANETARY_GRIDS.at(-1)!;
export const planetaryBytes = (n: number, m: number) => 2 * 2 * n * n * m + gridBytes(n, m);
const ENTRIES = ['gas', 'stamp', 'use_up', 'pack', 'spend', 'blur', 'last'] as const;
export const PLANETARY_BUILD_WGSL = `${hostSrc}\n${gasSrc}\n${buildSrc}`;

/** `gone`: whether nobody wants it any more. `uniforms`: the study's numbers. */
export async function makePlanetary(device: GPUDevice, W: WholeNebula, uniforms: GPUBuffer, n: number, m: number, gone: () => boolean = () => false): Promise<GPUTexture | null> {
  const C = GPUShaderStage.COMPUTE, U = GPUBufferUsage, T = GPUTextureUsage, module = device.createShaderModule({ code: PLANETARY_BUILD_WGSL, label: 'planetary nebula, its grid' });
  const own = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform' } }, ...[1, 2, 3].map(binding => ({ binding, visibility: C, buffer: { type: 'storage' as const } })),
    { binding: 4, visibility: C, buffer: { type: 'read-only-storage' } }, ...[5, 6].map(binding => ({ binding, visibility: C, texture: { viewDimension: '3d' as const, sampleType: 'unfilterable-float' as const } }))] });
  const study = device.createBindGroupLayout({ entries: [{ binding: 27, visibility: C, buffer: { type: 'uniform' } }] }), layout = device.createPipelineLayout({ bindGroupLayouts: [own, study] });
  const pipes = Object.fromEntries(await Promise.all(ENTRIES.map(async e => [e, await device.createComputePipelineAsync({ layout, compute: { module, entryPoint: e } })] as const))) as Record<typeof ENTRIES[number], GPUComputePipeline>;
  const knots = gridKnots(W, n), J = 32, stride = Math.ceil((n + 2) / 64) * 64, buf = (size: number, usage: number) => device.createBuffer({ size: Math.max(size, 32), usage });
  const strip = buf(4 * n * J * m, U.STORAGE), cells = buf(4 * stride * J * (2 * m + 1), U.STORAGE | U.COPY_SRC), taken = buf(8 * n * n, U.STORAGE | U.COPY_SRC), knotBuf = buf(knots.byteLength, U.STORAGE | U.COPY_DST);
  device.queue.writeBuffer(knotBuf, 0, knots);
  const half = () => device.createTexture({ size: [n, n, m], dimension: '3d', format: 'r16float', usage: T.TEXTURE_BINDING | T.COPY_DST }), rho = half(), left = half(), held: { destroy(): void }[] = [strip, cells, taken, knotBuf, rho, left];
  const flat = device.createTexture({ size: [1, 1, 1], dimension: '3d', format: 'r16float', usage: T.TEXTURE_BINDING }); held.push(flat);
  const star = device.createBindGroup({ layout: study, entries: [{ binding: 27, resource: { buffer: uniforms } }] });
  /** One submission: a job's passes, then a copy. `first`: of its directions; `from`: of its radii, for `gas`. */
  const run = async (passes: readonly (typeof ENTRIES[number])[], first: number, need: number, a: GPUTexture, b: GPUTexture, from = 0, copy?: { texture: GPUTexture; bytes: number; size: [number, number, number] }) => {
    const job = device.createBuffer({ size: 32, usage: U.UNIFORM | U.COPY_DST }), rows = passes.includes('last') ? Math.min(J, n + 2 - first) : Math.min(J, n - first), w = new Uint32Array([n, m, first, rows, stride, knots.length / 8, 0, from]);
    new Float32Array(w.buffer)[6] = need; device.queue.writeBuffer(job, 0, w);
    const g = device.createBindGroup({ layout: own, entries: [{ binding: 0, resource: { buffer: job } }, ...[strip, cells, taken, knotBuf].map((buffer, i) => ({ binding: i + 1, resource: { buffer } })), { binding: 5, resource: a.createView() }, { binding: 6, resource: b.createView() }] });
    const e = device.createCommandEncoder(), p = e.beginComputePass(); p.setBindGroup(0, g); p.setBindGroup(1, star);
    for (const x of passes) { p.setPipeline(pipes[x]); const all = x === 'pack' || x === 'blur'; p.dispatchWorkgroups(Math.ceil((x === 'last' ? n + 2 : x === 'pack' ? n / 2 : n) / 8), Math.ceil(rows / 8), x === 'gas' ? Math.min(16, m - from) : all ? m : 1); }
    p.end();
    if (copy) e.copyBufferToTexture({ buffer: cells, bytesPerRow: copy.bytes, rowsPerImage: rows }, { texture: copy.texture, origin: [0, first, 0] }, [copy.size[0], rows, copy.size[2]]);
    device.queue.submit([e.finish()]); await device.queue.onSubmittedWorkDone(); job.destroy();
  };
  try {
    for (let j = 0; j < n; j += J) {
      for (let k = 0; k < m; k += 16) { if (gone()) return null; await run(['gas'], j, 0, flat, flat, k); }
      await run(['stamp', 'use_up', 'pack'], j, 0, flat, flat, 0, { texture: rho, bytes: 2 * n, size: [n, J, m] });
    }
    const back = buf(8 * n * n, U.MAP_READ | U.COPY_DST); held.push(back);
    const e = device.createCommandEncoder(); e.copyBufferToBuffer(taken, 0, back, 0, 8 * n * n); device.queue.submit([e.finish()]); await back.mapAsync(GPUMapMode.READ);
    const t = new Float32Array(back.getMappedRange()); let sum = 0, all = 0; for (let i = 0; i < t.length; i += 2) { sum += t[i]!; all += t[i + 1]!; }
    const need = sum / all;
    for (let j = 0; j < n; j += J) await run(['spend', 'pack'], j, need, rho, flat, 0, { texture: left, bytes: 2 * n, size: [n, J, m] });
    const near = half(); held.push(near);
    for (let j = 0; j < n; j += J) await run(['blur', 'pack'], j, need, rho, left, 0, { texture: near, bytes: 2 * n, size: [n, J, m] });
    if (gone()) return null;
    const grid = device.createTexture({ label: 'planetary nebula', size: [n + 2, n + 2, 2 * m + 1], dimension: '3d', format: 'rgb9e5ufloat', usage: T.TEXTURE_BINDING | T.COPY_DST });
    for (let j = 0; j < n + 2; j += J) await run(['last'], j, need, rho, near, 0, { texture: grid, bytes: 4 * stride, size: [n + 2, J, 2 * m + 1] });
    return grid;
  } finally { for (const x of held) x.destroy(); }
}
