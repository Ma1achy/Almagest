import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const read = (file: string) => readFileSync(file, 'utf8');

it('has one page and no retired session, renderer or drawing hosts', () => {
  for (const path of [
    'old.html', 'headless.html', 'src/main.ts', 'src/headless.ts', 'src/app/boot.ts',
    'src/ui/engine.ts', 'src/session/renderer-session.ts', 'src/session/old-stage',
    'src/engine/renderer.ts', 'src/engine/body/pass.ts', 'src/engine/surface/host.ts',
    'src/engine/volume/host.ts', 'src/engine/gpu/frame-graph.ts', 'tests/unit/interface/rig.ts',
  ]) expect(existsSync(path), path).toBe(false);
  expect(read('index.html')).toContain('./src/app/main.ts');
});

it('keeps old spike banks, dust splats and the untiled cloud pass out of the renderer', () => {
  const points = read('src/engine/render/points/splat-types.wgsl');
  expect(points).not.toMatch(/spike_bank_count|PreppedSpike|ProjectedSplat2D|VolumetricUniform|eval_dust_filament|eval_hii_shell|eval_volumetric_inscatter/);
  expect(read('src/kinds/land/weather/columns/column.wgsl')).not.toMatch(/fn pages\(|@binding\([45]\)/);
});

it('keeps the offline meter in the drawing tool and obsolete layouts out of production', () => {
  expect(existsSync('src/makers/land/terrain-processes/terrain/' + 'exposure.ts')).toBe(false);
  expect(read('tools/studies/objects/terrain/exposure.ts')).toContain('whiteCard');
  const settings = [...readdirSync('src/engine/run/config').map(f => 'src/engine/run/config/' + f), 'src/engine/render/camera/flight/defaults.ts', 'src/universe/web/clipmap.ts'];
  expect(settings.length).toBeGreaterThan(5);
  for (const file of settings) expect(read(file), file).not.toMatch(/CLIPMAP_ON|PSF_SPRITE_TILE_PX|MAX_BRIGHT_SPIKE_CANDIDATES|VALIDATOR/);
  expect(read('src/engine/render/drawn/lines/camera.ts')).not.toMatch(/packView|INCL_BUCKETS\s*=/);
  expect(read('src/engine/render/drawn/sheets/merger/kernel.ts')).not.toMatch(/MJOB_LAYOUT|MSEL_LAYOUT|MSIM_LAYOUT/);
  expect(read('src/makers/cosmos/galaxy/physics/dust/field.ts')).not.toMatch(/function tileSampler|dustTileF16/);
});

it('keeps only the public names used by the bare engine, tree and sky callers', () => {
  expect(read('src/engine/render/debug-picture/pass.gpu.ts')).not.toMatch(/export \{[^}]*\b(Shape|SCREEN)\b/);
  expect(read('src/universe/catalogue/index.ts')).not.toMatch(/export \{[^}]*\bslice\b/);
  expect(read('src/universe/sky/index.ts')).not.toMatch(/interface (Listing|Counts)\b/);
});
