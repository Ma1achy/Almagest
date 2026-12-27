import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import field from '../../src/engine/volume/shaders/stellar-field.wgsl?raw';
import { lightLayers, MAX_LIGHT_LAYERS } from '../../src/engine/volume/light-layers';
import { MARCH_WGSL } from '../../src/engine/volume/march-wgsl';

const read = (file: string) => readFileSync(file, 'utf8');

it('the march writes only the two knot planes and transmitted light', () => {
  const stores = [...MARCH_WGSL.matchAll(/@binding\((\d+)\) var (\w+): texture_storage_2d</g)];
  expect(stores.map(m => m[2])).toEqual(['out_a', 'out_b', 'out_t']);
  expect(/\bdv_(mom|moment|ref)\b/.test(MARCH_WGSL)).toBe(false);
  const host = read('src/engine/volume/dust-volume.ts') + read('src/engine/volume/march-layouts.ts');
  expect([...host.matchAll(/\bstore\((\d+)\)/g)].map(m => m[1])).toEqual(stores.map(m => m[1]));
  expect(/dust march, depth|binding: 30\b/.test(host)).toBe(false);
  expect(host).not.toMatch(/this\.depth\b|views\[3\]/);
  expect(read('src/engine/volume/inspect-march.ts')).toContain(`'timed march', size: [width, height, ${stores.length}]`);
});

it('only prepares a catalogue for an approaching destination', () => {
  expect(read('src/session/renderer-session.ts').includes('prefetchScenario')).toBe(false);
  expect(read('src/session/universe.ts')).toContain('prefetchScenario?.(this.next!.params)');
});

it('passes the same interval to the split march with and without stored flows', () => {
  const flow = read('src/engine/volume/shaders/flow.wgsl');
  const calls = [...(MARCH_WGSL + flow).matchAll(/\bks_interval\(([^;{]*)\)\s*[{;]/g)];
  expect(calls.length).toBeGreaterThan(1);
  for (const [, args] of calls) expect(args!.replace(/\([^()]*\)/g, '').split(','), args).toHaveLength(6);
});

it('keeps one word per overdraw pixel and reads only the raster light and column for comparisons', () => {
  const raster = read('src/engine/points/shaders/tile-radiative-raster.wgsl');
  const sky = read('src/engine/light/sky/bindings.wgsl');
  for (const source of [raster, sky]) expect(source).toContain('fg_overdraw: array<f32>');
  expect(raster).toContain('fg_overdraw[pix_idx] = overdraw');
  expect(read('src/engine/renderer.ts')).toContain('overdraw ? numPixels * 4 : 4');
  const digest = read('tools/perf/observe.mjs');
  expect(digest).toContain('telescope.packed ? 8 : 16');
  expect(digest).not.toContain('fgTransBuf');
});

it('uses one vec4 per source from culling to spectra, every filter layer and closure', () => {
  const cull = read('src/engine/points/shaders/tile-cull-count.wgsl');
  expect([...cull.matchAll(/dust_emit\[(.*?)\]/g)].map(m => m[1])).toEqual(Array(5).fill('idx'));
  expect(read('src/engine/volume/shaders/stellar-spectra.wgsl')).toContain('dust_emit[i].xyz');
  expect(MARCH_WGSL).toContain('cluster_sed[tag].xyz');
  expect(read('tools/closure-cache/build.wgsl')).toContain('cluster_sed[h.tag].xyz');
  for (let n = 2; n <= MAX_LIGHT_LAYERS; n++) {
    const layers = lightLayers(field + MARCH_WGSL, n);
    for (let i = 0; i < n; i++) expect(layers).toContain(`cluster_sed[${i}u * stride + tag]`);
  }
  const host = read('src/engine/volume/dust-volume.ts');
  expect(host).toContain('EMIT_BYTES = 4 * Float32Array.BYTES_PER_ELEMENT');
  expect(host).toContain('i * this.emitCap * EMIT_BYTES, activeSlots * EMIT_BYTES');
  expect(host).toContain('n * Math.max(this.emitCap, 1) * EMIT_BYTES');
});

it('uses the CPU volume settings without allocating or uploading a second uniform', () => {
  expect(read('src/engine/renderer.ts')).not.toMatch(/volUniformBuf|volume settings/);
  expect(read('src/engine/gpu/frame-graph.ts')).not.toContain('volUniform');
  expect(read('src/engine/volume/dust-volume.ts')).not.toContain('_vol: GPUBuffer');
  expect(read('tools/moves/settings.mjs')).toContain('v.bind(...Array.from({ length: v.bind.length }');
});

it('keeps old spike banks, dust splats and the untiled cloud pass out of the renderer', () => {
  const points = read('src/engine/points/shaders/splat-types.wgsl');
  expect(points).not.toMatch(/spike_bank_count|PreppedSpike|ProjectedSplat2D|VolumetricUniform|eval_dust_filament|eval_hii_shell|eval_volumetric_inscatter/);
  expect(read('src/engine/points/shaders/tile-prefix-scatter.wgsl')).not.toMatch(/bright_spikes|spike_winner/);
  expect(read('src/kinds/weather/columns/column.wgsl')).not.toMatch(/fn pages\(|@binding\([45]\)/);
  expect(MARCH_WGSL).not.toContain('dust-volume-integrate');
  expect(MARCH_WGSL).not.toContain('dv_aspect');
  expect(read('src/engine/light/sky/detector.wgsl')).not.toContain('stack_preview');
});

it('keeps the offline meter in the drawing tool and obsolete layouts out of production', () => {
  expect(existsSync('src/makers/land/terrain/' + 'exposure.ts')).toBe(false);
  expect(read('tools/objects/terrain/exposure.ts')).toContain('whiteCard');
  const settings = [...readdirSync('src/engine/config').map(f => 'src/engine/config/' + f), 'src/core/camera-defaults.ts', 'src/universe/clipmap.ts'];
  expect(settings.length).toBeGreaterThan(5);
  for (const file of settings) expect(read(file), file).not.toMatch(/CLIPMAP_ON|PSF_SPRITE_TILE_PX|MAX_BRIGHT_SPIKE_CANDIDATES|VALIDATOR/);
  expect(read('src/engine/drawn/first/camera.ts')).not.toMatch(/packView|INCL_BUCKETS\s*=/);
  expect(read('src/engine/drawn/first/whole/merger-kernel.ts')).not.toMatch(/MJOB_LAYOUT|MSEL_LAYOUT|MSIM_LAYOUT/);
  expect(read('src/makers/galaxy/physics/dust/field.ts')).not.toMatch(/function tileSampler|dustTileF16/);
});

it('keeps only the public names used by the bare engine, tree and sky callers', () => {
  expect(read('src/engine/flat.ts')).not.toMatch(/export \{[^}]*\b(Shape|SCREEN)\b/);
  expect(read('src/engine/volume/host.ts')).not.toMatch(/export \{[^}]*\bVtDebugNode\b/);
  expect(read('src/universe/catalogue.ts')).not.toMatch(/export \{[^}]*\bslice\b/);
  expect(read('src/engine/body/tile-code.ts')).not.toContain('type TileKind ');
  expect(read('src/universe/sky.ts')).not.toMatch(/interface (Listing|Counts)\b/);
});
