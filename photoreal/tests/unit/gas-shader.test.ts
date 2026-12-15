import { it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gasShader } from '../../src/photometric/physics/gas/shader';

// b69c349 shader sources (tile-radiative-raster updated for shared perspective rays and stellar assignment,
// then for the dust volume: bindings 19-21 and transmittance at each splat's depth). Driver register allocation can change even
// when a newly added runtime branch is never taken.
it.each([
  ['splat-ext-volume', 'ab4d5203e3a79bf67a129790b7b27a8ef07b9c70ac7dff3d82e5bfd166362e82'],
  ['precompute-splat-lighting', 'c1710d83cd1850e104b3613b460c18abbca46498fe9e2076495a8f9d63d9d1f2'],
  ['tile-radiative-raster', 'a03d7e113def37edf500acee3995746a9133e11d983457386f17fa2a80318e21'],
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

it('resolves subpixel H II without changing the legacy filter', () => {
  const raw = readFileSync('src/shaders/photometric/tile-cull-count.wgsl', 'utf8');
  const legacy = gasShader(raw, false);
  expect(legacy).not.toContain('compact_hii');
  expect(legacy).toContain('let s_conv = sqrt(scale_raw * scale_raw + vec3<f32>(var_3d_aa));');
  // Check the unresolved Gaussian in the two extreme pixel phases.
  const variance = Number(raw.match(/select\(var_3d_aa, ([.\d]+) \//)?.[1]);
  for (const offset of [0, .5]) {
    let sum = 0;
    for (let i = -6; i <= 6; i++) sum += Math.exp(-.5 * (i + offset) ** 2 / variance);
    expect(Math.abs(sum * sum / (2 * Math.PI * variance) - 1)).toBeLessThan(.011);
  }
});
