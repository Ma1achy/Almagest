import { it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gasShader } from '../../src/photometric/physics/gas/shader';

// b69c349 shader sources (tile-radiative-raster updated for shared perspective rays and stellar assignment,
// then for the shared march and point-source transmittance). Driver register allocation can change even
// when a newly added runtime branch is never taken.
it.each([
  ['splat-ext-volume', 'ab4d5203e3a79bf67a129790b7b27a8ef07b9c70ac7dff3d82e5bfd166362e82'],
])('preserves the disabled %s module byte for byte', (name, digest) => {
  const raw = readFileSync('src/shaders/photometric/' + name + '.wgsl', 'utf8');
  expect(createHash('sha256').update(gasShader(raw, false)).digest('hex')).toBe(digest);
  expect(gasShader(raw, true)).toEqual(raw);
});

it('keeps the watchdog row uniform separate from G2 raster resources', () => {
  const slots = ['tile-sort', 'tile-radiative-raster'].flatMap(name => {
    const raw = readFileSync('src/shaders/photometric/' + name + '.wgsl', 'utf8');
    return Array.from(raw.matchAll(/@group\(0\)\s*@binding\((\d+)\)/g), m => m[1]);
  });
  expect(new Set(slots).size).toBe(slots.length);
});

it('routes every extended spectrum to the volume before point projection', () => {
  const cull = readFileSync('src/shaders/photometric/tile-cull-count.wgsl', 'utf8');
  const raster = readFileSync('src/shaders/photometric/tile-radiative-raster.wgsl', 'utf8');
  expect(cull).toMatch(/if \(!is_star_like\) \{[^}]+dust_emit\[[^}]+return;/);
  expect(raster).toContain('exp(-k_ext * dv_tau(mu_s.w))');
  expect(raster).not.toMatch(/ARCHETYPE_|self_atten_phi|dust_density/);
});
