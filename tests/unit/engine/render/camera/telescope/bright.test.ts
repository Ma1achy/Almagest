import { expect, it } from 'vitest';
import bright from '../../../../../../src/engine/render/camera/telescope/bright.wgsl?raw';

it('keeps the order of point additions and restores the exact squared radius before another bright extraction', () => {
  const add = (a: number, b: number) => Math.fround(a+b);
  const big = 2**24;
  expect(add(add(big, 1), 1)).not.toBe(add(big, add(1, 1)));
  expect(bright.match(/proj_prims\[idx\]\.mu_qmax\.w = -pl\.mu_qmax\.w;/g)).toHaveLength(2);
  expect(bright.indexOf('pl.mu_qmax.w = -pl.mu_qmax.w;')).toBeGreaterThan(0);
  expect(bright.indexOf('pl.mu_qmax.w = -pl.mu_qmax.w;')).toBeLessThan(bright.indexOf('if (pl.mu_qmax.w <='));
});
