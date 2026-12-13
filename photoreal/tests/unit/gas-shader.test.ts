import { it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gasShader } from '../../src/photometric/physics/gas/shader';

// b69c349 shader sources (tile-radiative-raster updated after perf:observe --proof). Driver register allocation can change even
// when a newly added runtime branch is never taken.
it.each([
  ['splat-ext-volume', 'ab4d5203e3a79bf67a129790b7b27a8ef07b9c70ac7dff3d82e5bfd166362e82'],
  ['precompute-splat-lighting', 'c1710d83cd1850e104b3613b460c18abbca46498fe9e2076495a8f9d63d9d1f2'],
  ['tile-radiative-raster', '79ef7974c300615e302b2131e359a2029a7e7a70b9e3be736c1e1730ce327af6'],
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
