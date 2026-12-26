/** What lab.mjs runs in a page: a study's own shader and maps, and a kernel that sends parallel rays through it as the old programs did. */
import hostSrc from '../../src/shaders/photometric/study/host.wgsl?raw';
import { studyBuild, studySource, type StudyId } from '../../src/photometric/study/index';
import { studyUniform } from '../../src/photometric/study/uniform';
import { knotList, LIST_ROWS } from '../../src/photometric/study/planetary';
import { makeNet } from '../../src/photometric/study/net';
import { DEPTH_PC, edgePlane, edgeShape } from '../../src/photometric/study/edge-gas';
import { edgeTexels, putPlane } from '../../src/photometric/study/edge';
import { makePlanetary } from '../../src/photometric/study/planetary-make';
import edgeData from '../../src/photometric/study/edge.json';
import data from '../../src/photometric/study/debris.json';

/** The stack of planes as edge.ts makes it, here on the page's own thread. */
function edgeMap(d: GPUDevice, W: number, planes: number): GPUTexture {
  const { H } = edgeShape(W), texture = d.createTexture({ size: [W, H, 6 * (planes + 2)], dimension: '3d', format: 'rgb9e5ufloat', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  for (let k = 0; k < planes; k++) putPlane(d.queue, texture, edgeTexels(edgePlane(-DEPTH_PC / 2 + (k + .5) * DEPTH_PC / planes, W), W * H), k, planes, W, H);
  return texture;
}
/** Rays go from side to side of the ball that holds the object; net.py's through the picture's own cube, looking in the middle of each step. */
export async function draw(name: StudyId, W: number, H: number, K: number, steps: number, grid: [number, number]) {
  const ad = (await navigator.gpu.requestAdapter())!, d = await ad.requestDevice({ requiredLimits: { maxBufferSize: ad.limits.maxBufferSize, maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize } });
  d.addEventListener('uncapturederror', e => console.log('GPU', (e as GPUUncapturedErrorEvent).error.message.slice(0, 700)));
  const s = studyBuild(name); if (s.edge) s.own[3] = grid[1]; s.steps = steps || (s.kind === 'debris' ? 260 : s.kind === 'net' ? 900 : s.kind === 'edge' ? 256 : 1);
  const U = GPUBufferUsage, C = GPUShaderStage.COMPUTE, T = GPUTextureUsage, rows = studyUniform(s, []), u = d.createBuffer({ size: rows.byteLength, usage: U.UNIFORM | U.COPY_DST }); d.queue.writeBuffer(u, 0, rows);
  const t0 = performance.now(), flat = (format: GPUTextureFormat, size: number[]) => d.createTexture({ size, dimension: '3d', format, usage: T.TEXTURE_BINDING | T.COPY_DST });
  const field = s.nebula ? (await makePlanetary(d, s.nebula, u, ...grid))! : s.net ? await makeNet(d, s.net) : s.edge ? edgeMap(d, W, grid[1]) : flat('rgba16float', [1, 1, 1]), list = flat('rgba32uint', s.nebula ? [1024, LIST_ROWS, 1] : [1, 1, 1]);
  console.log(`maps ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  // Parallel rays: an eye very far off, with the pixel the picture has.
  if (s.nebula) d.queue.writeTexture({ texture: list }, knotList(s.nebula, s.view.map(x => -1e4 * x) as [number, number, number], 2 * s.half / H), { bytesPerRow: 16384, rowsPerImage: LIST_ROWS }, [1024, LIST_ROWS, 1]);
  const n = W * H * K, o = d.createBuffer({ size: 4 * n, usage: U.STORAGE | U.COPY_SRC }), v = d.createBuffer({ size: 16, usage: U.UNIFORM | U.COPY_DST }), v3 = (a: readonly number[]) => `vec3f(${a.join(', ')})`;
  const code = `${hostSrc}\n${studySource(s.kind)}
@group(0) @binding(0) var<storage, read_write> shot: array<f32>;
@group(0) @binding(1) var<uniform> at: vec4f;
fn jit(x: u32, y: u32) -> f32 { var h = x * 0x8da6b343u + y * 0xd8163841u + 0xcb1ab31fu + 5u * 0x9E3779B1u; h = (h ^ (h >> 16u)) * 0x7feb352du; h = (h ^ (h >> 15u)) * 0x846ca68bu; return f32((h ^ (h >> 16u)) >> 8u) / 16777216.0; }
@compute @workgroup_size(8, 8) fn shoot(@builtin(global_invocation_id) id: vec3u) {
  let q = vec2u(id.x, id.y + u32(at.x)); if (q.x >= ${W}u || q.y >= ${H}u) { return; }
  let u = (2.0 * (f32(q.x) + 0.5) / ${W}.0 - 1.0) * ${s.half * W / H}; let v = (1.0 - 2.0 * (f32(q.y) + 0.5) / ${H}.0) * ${s.half};
  let o = ${v3(s.right)} * u + ${v3(s.up)} * v; let d = ${v3(s.view)};
  let h2 = ${s.kind === 'net' ? `${s.half ** 2}` : 'study[STUDY_FRAME].y * study[STUDY_FRAME].y - u * u - v * v'}; if (h2 <= 0.0) { return; }
  st_look(o, d, -sqrt(h2), sqrt(h2), ${2 * s.half / H}, ${s.kind === 'net' || s.kind === 'edge' ? '0.5' : 'jit(q.x, q.y)'});
  for (var c = 0u; c < ${K}u; c++) { shot[(q.y * ${W}u + q.x) * ${K}u + c] = st_out[c]; }
}`;
  const layout0 = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'storage' } }, { binding: 1, visibility: C, buffer: { type: 'uniform' } }] });
  const layout1 = d.createBindGroupLayout({ entries: [{ binding: 27, visibility: C, buffer: { type: 'uniform' } }, { binding: 28, visibility: C, texture: { viewDimension: '3d' } }, { binding: 29, visibility: C, texture: { viewDimension: '3d', sampleType: 'uint' } }, { binding: 30, visibility: C, sampler: {} }] });
  const m = d.createShaderModule({ code }); for (const x of (await m.getCompilationInfo()).messages) if (x.type === 'error') console.log('WGSL', x.lineNum, x.message, code.split('\n')[x.lineNum - 1]);
  const pipe = await d.createComputePipelineAsync({ layout: d.createPipelineLayout({ bindGroupLayouts: [layout0, layout1] }), compute: { module: m, entryPoint: 'shoot' } });
  const g0 = d.createBindGroup({ layout: layout0, entries: [{ binding: 0, resource: { buffer: o } }, { binding: 1, resource: { buffer: v } }] });
  const g1 = d.createBindGroup({ layout: layout1, entries: [{ binding: 27, resource: { buffer: u } }, { binding: 28, resource: field.createView() }, { binding: 29, resource: list.createView() }, { binding: 30, resource: d.createSampler({ magFilter: 'linear', minFilter: 'linear' }) }] });
  for (let y = 0; y < H; y += 32) { d.queue.writeBuffer(v, 0, Float32Array.of(y, 0, 0, 0)); const e = d.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0, g0); p.setBindGroup(1, g1); p.dispatchWorkgroups(Math.ceil(W / 8), 4); p.end(); d.queue.submit([e.finish()]); await d.queue.onSubmittedWorkDone(); }
  const r = d.createBuffer({ size: 4 * n, usage: U.MAP_READ | U.COPY_DST }), e = d.createCommandEncoder(); e.copyBufferToBuffer(o, 0, r, 0, 4 * n); d.queue.submit([e.finish()]); await r.mapAsync(GPUMapMode.READ);
  const b = new Uint8Array(r.getMappedRange()); let str = ''; for (let i = 0; i < b.length; i += 32768) str += String.fromCharCode(...b.subarray(i, i + 32768));
  console.log(`all ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  // Each light in the old program's own numbers.
  return { b64: btoa(str), names: s.channels.map(c => c.name), scale: s.kind === 'debris' ? data[name as keyof typeof data].level.map((x, c) => c < 14 && x > 0 ? x : 1) : s.edge ? edgeData.level : Array<number>(K).fill(1) };
}
