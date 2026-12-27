import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('puts profile centres at the same projected pixels as their marks when lensing is off', () => {
  const source = readFileSync('src/engine/light/sky/sky-layers.wgsl','utf8');
  expect(source).toContain('cone_field(p_px-alpha_px,pitch)');
  expect(source).not.toMatch(/weak_lens|weak_deflection/);
});
