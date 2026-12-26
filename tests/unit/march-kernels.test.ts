import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { DustVolume } from '../../src/engine/volume/dust-volume';
import { MARCH_WGSL as march } from '../../src/engine/volume/march-wgsl';

it('sends a dense tile where any ray crosses two systems to the kernel that walks them all', () => {
  const fn = (name: string) => march.match(new RegExp(`fn ${name}\\([\\s\\S]*?\\n?}\\n`))![0];
  const code = `${fn('ks_pixel_bits')}${fn('ks_tile_class')}
    @group(0) @binding(0) var<storage, read_write> d: array<vec4u>;
    @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) g: vec3u) {
      let a = d[g.x];
      d[g.x].x = ks_tile_class(ks_pixel_bits(a.x, a.y) | ks_pixel_bits(a.z, a.w));
    }`;
  // Two pixels of a tile: (class, systems crossed) each, then the tile's class.
  const cases = [
    [0, 0, 0, 0, 0], [0, 0, 1, 0, 1], [1, 1, 1, 2, 1], [1, 1, 2, 1, 2],
    [2, 1, 1, 2, 3], [2, 1, 3, 2, 3], [1, 2, 4, 1, 4], [2, 1, 4, 2, 4],
  ];
  const data = new Uint32Array(cases.flatMap(c => c.slice(0, 4)));
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', cases.length, { 0: [data] });
  expect(cases.map((_, i) => data[4 * i])).toEqual(cases.map(c => c[4]));
});

it('reports sky rays for the displayed picture until its next march, even when the march cannot start', async () => {
  const volume = new DustVolume(), encoder = {} as GPUCommandEncoder;
  const at = () => ({});
  Object.assign(volume, { enabled: true, camera: {}, vt: {}, sky: { sources: () => at }, skyShown: true });
  volume.encode(encoder, 0, undefined, undefined, true, 0);
  expect((await volume.raySources(false)).at).toBe(at);
  volume.encode(encoder, 0, undefined, undefined);
  expect(volume.skyShown).toBe(false);
  expect((await volume.raySources(false)).at).not.toBe(at);
});

it('marches the whole width after a resize within one tile column', () => {
  const g = globalThis as Record<string, unknown>;
  g.GPUBufferUsage ??= new Proxy({}, { get: () => 0 });
  g.GPUTextureUsage ??= new Proxy({}, { get: () => 0 });
  const written = new Map<unknown, ArrayLike<number>>();
  const device = {
    createBuffer: () => ({ destroy() {} }), createTexture: () => ({ destroy() {}, createView: () => ({}) }),
    createBindGroup: (d: { entries: { resource: { buffer: unknown } }[] }) => d.entries[0]!.resource.buffer,
    queue: { writeBuffer: (b: unknown, _: number, data: ArrayLike<number>) => written.set(b, data) },
  };
  const dv = Object.assign(new DustVolume(), { device, ksBandLayout: {} }) as unknown as
    { ensureHalf(w: number, h: number): boolean; ksStripeBg(y: number, rows: number, width: number): unknown };
  for (const w of [945, 950, 960, 961, 948]) {
    dv.ensureHalf(w, 500);
    expect(written.get(dv.ksStripeBg(0, 500, w))![3]).toBe(w);
  }
});

it('marches in one kernel all that the split ones do: pages, kept skies and layers are made by it', () => {
  const body = (name: string) => march.slice(march.indexOf(`fn ${name}(`)).split(/\n}\n/)[0]!;
  const one = body('m_march'), split = body('ks_prim');
  // What a span holds and what a step adds. The rest of ks_prim is about its tiles.
  const reads = [...new Set([...split.matchAll(/\b((?:hii|gk|vt|hs|crf)_\w+|m_glow|m_sheet_step|dv_gas_light|dv_step_light|dv_hit_light)\(/g)].map(m => m[1]!))];
  expect(reads).toEqual(expect.arrayContaining(['hii_begin', 'hii_step', 'hii_limit', 'gk_begin', 'vt_prims_march', 'vt_sample_march', 'm_glow']));
  for (const f of reads) expect(one, `${f} is only in ks_prim`).toContain(`${f}(`);
});
