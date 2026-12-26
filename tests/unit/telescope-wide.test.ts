import { afterEach, expect, it, vi } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { autoExposurePass } from '../../src/engine/gpu/frame-graph';
import { TelescopePass } from '../../src/engine/gpu/telescope';
import { SUMS_CORE, buildSumsTable, sumsStrideFor } from '../../src/engine/gpu/telescope-pyramid';
import { TELESCOPE_PRESETS } from '../../src/engine/camera/observe/telescope';
import bright from '../../src/engine/camera/shaders/telescope-bright.wgsl?raw';
import pyramid from '../../src/engine/camera/shaders/telescope-pyramid.wgsl?raw';

afterEach(() => { vi.unstubAllGlobals(); });

const R = 150, SIDE = 2 * R + 1, W = 211, H = 171;
/** A steep core with a wide, lopsided aureole, unit integral. */
const kernel = (() => {
  const k = new Float64Array(SIDE * SIDE);
  let sum = 0;
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) sum += k[(y + R) * SIDE + x + R] = (1 + .2 * Math.sin(x)) / (.3 + x * x + y * y) ** 1.25;
  return k.map(v => v / sum);
})();
function mass(px: number, py: number, rAct = R) {
  let m = 0;
  for (let y = Math.max(-rAct, -py); y <= Math.min(rAct, H - 1 - py); y++)
    for (let x = Math.max(-rAct, -px); x <= Math.min(rAct, W - 1 - px); x++) m += kernel[(y + R) * SIDE + x + R]!;
  return m;
}
const fn = (src: string, name: string) => src.match(new RegExp(`fn ${name}\\([\\s\\S]*?\\n}\\n`))![0];

it.each([1, 2, 4])('normalises frame edges by the light the kernel leaves inside (wing cells of %i px)', (stride) => {
  const { sums, sumsRadius, interiorMass } = buildSumsTable([kernel, kernel, kernel], R, stride);
  const points: number[] = [];
  for (const x of [0, 1, 2, 3, 5, 8, 31, 64, 65, 66, 105, 147, W - 66, W - 4, W - 3, W - 2, W - 1])
    for (const y of [0, 1, 70, H - 2, H - 1]) for (const r of [R, 25, 101]) points.push(x, y, r, 0);
  const n = points.length / 4;
  const run = (code: string) => {
    const data = Float32Array.from(points);
    new WgslExec(new WgslParser().parse(`const SUMS_CORE: i32 = ${pyramid.match(/SUMS_CORE: i32 = (\d+)/)![1]};
      ${code}
      @group(0) @binding(0) var<storage, read_write> data: array<vec4f>;
      @group(0) @binding(1) var<storage, read> table: array<f32>;
      @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) g: vec3u) {
        let p = data[g.x]; data[g.x].w = probe(i32(p.x), i32(p.y), i32(p.z)).y; }`))
      .dispatchWorkgroups('main', n, { 0: [data, sums] });
    return data;
  };
  expect(SUMS_CORE).toBe(64);
  const edge = run(`struct Cfg { srcSize: vec2<u32>, fullRadius: u32, flags: u32, interiorMass: vec4<f32> }
    const cfg = Cfg(vec2<u32>(${W}u, ${H}u), ${sumsRadius}u, ${Math.log2(stride) << 5}u, vec4<f32>(${interiorMass[0]}, ${interiorMass[1]}, ${interiorMass[2]}, 0.0));
    ${fn(pyramid, 'prefixAt').replace('sumsTable', 'table')}${fn(pyramid, 'massNode')}${fn(pyramid, 'edgeMass3')}
    fn probe(x: i32, y: i32, r: i32) -> vec3<f32> { return edgeMass3(vec2<i32>(x, y)); }`);
  const box = run(`struct Cfg { size: vec2<u32>, sumsRadius: u32, sumsStride: u32 }
    const cfg = Cfg(vec2<u32>(${W}u, ${H}u), ${sumsRadius}u, ${stride}u);
    ${fn(bright, 'sumsPrefixAt').replace('sumsExact', 'table')}${fn(bright, 'massNode')}${fn(bright, 'boxMassAt')}
    fn probe(x: i32, y: i32, r: i32) -> vec3<f32> { return boxMassAt(x, y, r); }`);
  // One bin of the wing at most is rounded away on each side.
  const tolerance = stride === 1 ? 1e-5 : 4e-3 * stride / 2;
  for (let i = 0; i < n; i++) {
    const [x, y, r] = points.slice(4 * i) as [number, number, number];
    expect(Math.abs(edge[4 * i + 3]! / mass(x, y) - 1), `edge ${x},${y}`).toBeLessThan(tolerance);
    expect(Math.abs(box[4 * i + 3]! / mass(x, y, r) - 1), `box ${x},${y} r ${r}`).toBeLessThan(tolerance);
  }
});

it('keeps the mass tables within the default binding at every radius', () => {
  for (let r = 300; r < 8192; r += 7) {
    const s = sumsStrideFor(r), half = s === 1 ? r : SUMS_CORE + Math.ceil((r - SUMS_CORE) / s);
    expect(3 * (2 * half + 2) ** 2 * 4, `radius ${r}`).toBeLessThan(128 * 2 ** 20);
  }
});

function device() {
  const live = new Set<{ size: number }>();
  const d = {
    limits: { minUniformBufferOffsetAlignment: 256, maxComputeWorkgroupsPerDimension: 65535, maxBufferSize: 2 ** 28, maxStorageBufferBindingSize: 2 ** 27 },
    createTexture: vi.fn(), createShaderModule: vi.fn(), createBindGroupLayout: vi.fn(), createPipelineLayout: vi.fn(),
    createComputePipeline: ({ compute }: { compute: { entryPoint: string } }) => compute.entryPoint,
    createBuffer: ({ size }: { size: number }) => {
      const b = { size, destroy: () => { live.delete(b); } };
      live.add(b);
      return b;
    },
    createBindGroup: () => ({}), queue: { writeBuffer: () => {} },
  };
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 128, UNIFORM: 64, COPY_DST: 8, COPY_SRC: 4 }).stubGlobal('GPUTextureUsage', {}).stubGlobal('GPUShaderStage', {});
  return { device: d as unknown as GPUDevice, live };
}

it('fills the meter itself when a detector-only frame meters the image again', () => {
  const { device: d } = device();
  const { camera, survey } = TELESCOPE_PRESETS.hst;
  const pass = new TelescopePass(d, 64, 64);
  pass.prepare({ camera: { ...camera, presetId: 'ideal_space', virtualCamera: true, apertureDiameterM: 24 }, survey });
  pass.bindMeter({} as GPUBuffer, {} as GPUBuffer, {} as GPUBuffer);
  let log: string[] = [];
  const enc = { beginComputePass: () => ({ setPipeline: (n: string) => log.push(n), setBindGroup() {}, dispatchWorkgroups() {}, end() {} }) } as unknown as GPUCommandEncoder;
  const ctx = { telescope: pass, b: { autoExpHistPipe: 'histogram', autoExpAdaptPipe: 'adapt' }, timestampWrites() {}, width: 64, height: 64 } as unknown as Parameters<typeof autoExposurePass.encode>[1];
  pass.encode(enc, undefined, undefined, undefined, true, true);
  expect(pass.metered).toBe(true);
  log = [];
  autoExposurePass.encode(enc, ctx);
  expect(log).toEqual(['adapt']);         // binned by the telescope's last pass
  autoExposurePass.encode(enc, ctx);      // the reduction emptied those bins
  expect(log).toEqual(['adapt', 'histogram', 'adapt']);
});

it('frees every buffer of a pyramid with filter layers and uploads no unread kernel', () => {
  const { device: d, live } = device();
  const { camera, survey } = TELESCOPE_PRESETS.jwst;
  const pass = new TelescopePass(d, 512, 512);
  const supplements = [{ wavelengths: [1.5, 1.5, 1.5], narrow: false }] as unknown as Parameters<TelescopePass['prepare']>[0]['supplements'];
  pass.prepare({ ...TELESCOPE_PRESETS.jwst, camera, survey, supplements });
  expect(pass.activePyramid).toBeDefined();
  const { hfRadius } = pass.activePyramid!;
  expect([...live].filter(b => b.size === 12 * (2 * hfRadius + 1) ** 2)).toHaveLength(0);
  pass.destroy();
  expect(live.size).toBe(0);
});

it('uploads bright extraction parameters once for each change in count or optical threshold', () => {
  const { device: d } = device();
  const pass = new TelescopePass(d, 64, 64);
  Object.assign(pass, { activePyramid: {sumsRadius: 1, sumsStride: 1, hfRadius: 1, rEe998: 1} });
  const writes = vi.spyOn(d.queue, 'writeBuffer');
  const params = pass as unknown as { writeBrightParams(n: number): void };
  params.writeBrightParams(10); params.writeBrightParams(10);
  params.writeBrightParams(11); pass.brightThresh++; params.writeBrightParams(11);
  expect(writes.mock.calls.map(row => row[2].byteLength)).toEqual([48,48,48]);
  pass.destroy();
});
