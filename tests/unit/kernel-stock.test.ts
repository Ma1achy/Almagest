import { expect, it } from 'vitest';
import { frameKernels } from '../../tools/perf/frame-kernels';
import { kernelStock } from '../../tools/perf/kernel-stock';

it('measures padded arrays and only the state reached by an entry', () => {
  const rows = kernelStock(`
struct Record { a: vec3f, b: u32 }
var<private> held: array<Record, 3>;
var<workgroup> tile: array<vec3f, 4>;
fn get() -> u32 { return held[0].b; }
@compute @workgroup_size(8, 8) fn one() { var m = Record(); tile[0] = vec3f(f32(get())) + m.a; }
@compute @workgroup_size(1) fn two() { let tile = array<f32, 2>(1.0, 2.0); var a: array<f32, 8>; a[0] = tile[0]; }`);
  expect(rows[0]).toMatchObject({ privateBytes: 48, groupBytes: 64, groupBytesPerLane: 1, called: 2, localArrayBytes: 0, localStructBytes: 16 });
  expect(rows[1]).toMatchObject({ privateBytes: 0, groupBytes: 0, localArrayBytes: 40, called: 1 });
});

it('inventories the composed frame and includes the actual storage formats', async () => {
  const seen = new Set<string>();
  for (const [name, code] of frameKernels()) {
    await new Promise<void>(resolve => setImmediate(resolve));
    const rows = kernelStock(code);
    expect(rows.length, name).toBeGreaterThan(0);
    seen.add(name);
    for (const r of rows) {
      if (r.entry === 'ks_prim') expect(r.memberArrays.some(a => a.includes('mhits.glow '))).toBe(true);
      if (r.entry === 'gather') expect(r.writes).toContain('moments');
      if (name === 'clear') expect(r.writes).toEqual(['layer_light/r32uint', 'layer_through/rgba8unorm', 'layer_dist/r32float']);
      if (name === 'body-bare') expect(r.structs.some(x => x.includes('LandHit'))).toBe(true);
      if (name === 'body-star') expect(r.groupBytes).toBe(12288);
      if (name === 'body-living') expect(r.localArrayBytes).toBeGreaterThan(0);
      if (name === 'sort-bare') expect(r.groupBytes).toBe(4);
    }
  }
  for (const name of ['march', 'display', 'telescope', 'items-join', 'body-star', 'starlight-fill', 'starlight']) expect(seen.has(name)).toBe(true);
}, 120000);

it('includes the visited scenes, their ground variants and every item light in the full inventory', async () => {
  const { sets } = await import('./engine/trace-sets');
  const { KINDS } = await import('../../src/kinds');
  const names = new Set<string>();
  for (const [name, code] of frameKernels(true)) {
    names.add(name);
    if (name.startsWith('body-')) expect(code).toContain('body_tiles');
    await new Promise<void>(resolve => setImmediate(resolve));
  }
  for (const set of sets().keys()) expect(names.has('body-' + (set || 'bare'))).toBe(true);
  for (const kind of KINDS) expect(names.has('light-' + kind.id)).toBe(true);
  expect(names.has('body-living+rings+mist')).toBe(true);
}, 120000);
