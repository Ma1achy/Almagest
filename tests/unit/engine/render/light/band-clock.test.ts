import { expect, it } from 'vitest';
import { bandsAfter } from '../../../../../src/engine/render/light/band-clock.gpu';

it('grows and shrinks to the aim, and never below one band', () => {
  let bands = 1;
  const costMs = 1.4, most: number[] = [];
  for (let i = 0; i < 12; i++) { most.push(bands * costMs); bands = bandsAfter(bands, bands * costMs, 20); }
  expect(Math.max(...most)).toBeLessThanOrEqual(20);
  expect(bands * costMs).toBeGreaterThan(10);
  expect(bandsAfter(10, 200, 20)).toBe(1);
  expect(bandsAfter(1, 900, 20)).toBe(1);
  expect(bandsAfter(3, 0, 20)).toBe(12);
});
