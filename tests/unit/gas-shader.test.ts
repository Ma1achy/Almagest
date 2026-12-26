import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// b69c349 shader sources (tile-radiative-raster updated for shared perspective rays and stellar assignment,
// then for the shared march and point-source transmittance). Driver register allocation can change even
// when a newly added runtime branch is never taken.

it('keeps the watchdog row uniform separate from G2 raster resources', () => {
  const slots = ['engine/points/shaders/tile-sort', 'engine/points/shaders/tile-radiative-raster'].flatMap(name => {
    const raw = readFileSync('src/' + name + '.wgsl', 'utf8');
    return Array.from(raw.matchAll(/@group\(0\)\s*@binding\((\d+)\)/g), m => m[1]);
  });
  expect(new Set(slots).size).toBe(slots.length);
});

it('routes every extended spectrum to the volume before point projection', () => {
  const cull = readFileSync('src/engine/points/shaders/tile-cull-count.wgsl', 'utf8');
  const raster = readFileSync('src/engine/points/shaders/tile-radiative-raster.wgsl', 'utf8');
  expect(cull).toMatch(/if \(!is_star_like\) \{[^}]+dust_emit\[[^}]+return;/);
  expect(raster).toContain('exp(-k_ext * dv_tau(mu_s.w))');
  expect(raster).not.toMatch(/ARCHETYPE_|self_atten_phi|dust_density/);
});
