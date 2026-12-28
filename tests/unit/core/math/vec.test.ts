import { expect, it } from 'vitest';
import { cosh, sinh } from '../../../../src/core/math/det';
import { cross, dot, unit } from '../../../../src/core/math/vec';

it('keeps a direction when squaring its components would overflow or underflow', () => {
  for (const size of [1e-200, 1, 1e200]) {
    const axis = [3 * size, -4 * size, 0] as const;
    const normal = unit(axis);
    expect(normal[0]).toBeCloseTo(.6, 15);
    expect(normal[1]).toBeCloseTo(-.8, 15);
    expect(dot(normal, cross(normal, [0, 0, 1]))).toBe(0);
  }
});

it('uses the same hyperbolic functions for both directions of travel', () => {
  for (const x of [.001, .5, 1]) {
    expect(cosh(-x)).toBe(cosh(x));
    expect(cosh(x) ** 2 - sinh(x) ** 2).toBeCloseTo(1, 14);
  }
});
